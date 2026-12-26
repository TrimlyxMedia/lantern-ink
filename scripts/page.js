// page.js - runs inside the film page, put there by browser.mjs: contact sheets and measuring. MIT licence.
(() => {
  const picture = async () => { const image = new Image(); image.src = window.frameData(); await image.decode(); return image; };
  let canvas, pen, options;

  window.__ink = {
    // options: { count, cols, width }; the height of a field follows the shape of the film
    async sheet(o) { options = o; canvas = null; return true; },
    async add(index, t, label) {
      await window.renderAt(t);
      if (window.__contextLost) throw new Error('the graphics card dropped the picture (context lost)');
      const image = await picture(), { count, cols, width } = options, gap = 4, height = Math.round(width * image.naturalHeight / image.naturalWidth);
      if (!canvas) {
        const rows = Math.ceil(count / cols);
        canvas = document.createElement('canvas'); canvas.width = cols * (width + gap) + gap; canvas.height = rows * (height + gap) + gap;
        pen = canvas.getContext('2d'); pen.fillStyle = '#3a3a3a'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.imageSmoothingQuality = 'high';
      }
      const x = gap + (index % cols) * (width + gap), y = gap + Math.floor(index / cols) * (height + gap), size = Math.max(11, Math.round(width / 26));
      pen.drawImage(image, x, y, width, height);
      pen.font = `600 ${size}px system-ui, sans-serif`; pen.textBaseline = 'middle';
      const w = pen.measureText(label).width;
      pen.fillStyle = 'rgba(0,0,0,.72)'; pen.fillRect(x, y, w + size, size * 1.6); pen.fillStyle = '#ffe9a8'; pen.fillText(label, x + size / 2, y + size * .84);
      return true;
    },
    finish: () => canvas.toDataURL('image/jpeg', .9),

    // Draws the frames from..to one after the other and gives what checkAt says, with the mean brightness (0 to 255) of each picture.
    async measure(from, to, fps) {
      const small = window.__small ||= Object.assign(document.createElement('canvas'), { width: 96, height: 54 });
      const area = small.getContext('2d', { willReadFrequently: true }), rows = [];
      area.imageSmoothingQuality = 'high';
      for (let f = from; f <= to; f++) {
        const shot = await window.renderAt(f / fps);
        area.drawImage(await picture(), 0, 0, 96, 54);
        const d = area.getImageData(0, 0, 96, 54).data; let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
        rows.push({ frame: f, light: sum / (96 * 54), drawn: shot, check: window.checkAt ? await window.checkAt(f / fps) : null });
        if (window.__contextLost) throw new Error('the graphics card dropped the picture (context lost)');
      }
      return rows;
    },
  };
})();

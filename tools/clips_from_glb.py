"""Sample glTF 2 skeletons in world axes using NumPy."""
import argparse
import json
import struct
from pathlib import Path
from functools import cache
import numpy as np

UAL = dict(pelvis="Hips", spine_01="Spine", spine_02="Spine1",
           spine_03="Spine2", neck_01="Neck", Head="Head")
for suffix, side in (("_l", "Left"), ("_r", "Right")):
    for name, dst in dict(clavicle="Shoulder", upperarm="Arm", lowerarm="ForeArm",
                          hand="Hand", thigh="UpLeg", calf="Leg",
                          foot="Foot", ball="ToeBase").items():
        UAL[name + suffix] = side + dst
    for finger in ("index", "middle", "pinky", "ring", "thumb"):
        for i in range(1, 4):
            UAL[f"{finger}_0{i}{suffix}"] = side + "Hand" + finger.title() + str(i)


def unit(q):
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def mul(a, b):
    v, w = a[..., :3], a[..., 3:]
    x, y = b[..., :3], b[..., 3:]
    return np.concatenate((w*x + y*v + np.cross(v, x),
                           w*y - (v*x).sum(-1, keepdims=True)), axis=-1)


def rotate(q, p):
    v = q[..., :3]
    return p + 2*np.cross(v, np.cross(v, p) + q[..., 3:]*p)


def sample(t, x, y, mode, rotation):
    if len(x) == 1:
        return y[1 if mode == "CUBICSPLINE" else 0]
    t = np.clip(t, x[0], x[-1])
    i = x.searchsorted(t, side="right") - 1
    if mode == "STEP":
        return y[i]
    i = i.clip(0, len(x)-2)
    dt = (x[i+1]-x[i])[:, None]
    f = (t[:, None]-x[i, None])/dt
    if mode == "CUBICSPLINE":
        a, b = y[3*i+1], y[3*i+4]
        return (a + f*f*(3-2*f)*(b-a)
                + dt*f*(1-f)*((1-f)*y[3*i+2] - f*y[3*i+3]))
    a, b = y[i], y[i+1]
    if not rotation:
        return a + (b-a)*f
    dot = (a*b).sum(-1, keepdims=True)
    angle = np.arccos(np.minimum(abs(dot), 1-1e-12))
    return a*np.sin(angle*(1-f)) + np.where(dot < 0, -b, b)*np.sin(angle*f)


class GLB:
    def __init__(self, file):
        data = Path(file).read_bytes()
        magic, version, _, size, tag = struct.unpack_from("<4sIII4s", data)
        if (magic, version, tag) != (b"glTF", 2, b"JSON"):
            raise ValueError("Expected glTF 2 binary")
        self.g = json.loads(data[20:20+size])
        self.data = memoryview(data)[28+size:]
        self.nodes = self.g["nodes"]
        self.parent = {j: i for i, node in enumerate(self.nodes)
                       for j in node.get("children", [])}
        self.animations = {a.get("name", str(i)): a for i, a in
                           enumerate(self.g.get("animations", []))}

    def read(self, index):
        a = self.g["accessors"][index]
        if a["componentType"] != 5126 or "sparse" in a:
            raise ValueError("Expected dense float animation accessors")
        v = self.g["bufferViews"][a["bufferView"]]
        d = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        return np.ndarray((a["count"], d), "<f4", self.data,
                          v.get("byteOffset", 0)+a.get("byteOffset", 0),
                          (v.get("byteStride", d*4), 4)).astype(float)

    def duration(self, a):
        return max(self.read(s["input"])[-1, 0] for s in a["samplers"])

    def clip(self, name, mapping=UAL, fps=24):
        a = self.animations[name]
        end = self.duration(a)
        t = np.linspace(0, end, max(2, round(end*fps)+1))
        tracks = {}
        for c in a["channels"]:
            target = c["target"]
            path = target["path"]
            if path not in ("rotation", "translation", "scale"):
                continue
            s = a["samplers"][c["sampler"]]
            tracks[target["node"], path] = sample(
                t, self.read(s["input"])[:, 0], self.read(s["output"]),
                s.get("interpolation", "LINEAR"), path == "rotation")

        @cache
        def world(i, animated):
            node = self.nodes[i]
            if "matrix" in node:
                raise ValueError("Convert matrix nodes to TRS before exporting")

            def get(k, default):
                base = node.get(k, default)
                return np.asarray(tracks.get((i, k), base) if animated else base, float)
            p = get("translation", [0]*3)
            q = unit(get("rotation", [0, 0, 0, 1]))
            s = get("scale", [1]*3)
            if i in self.parent:
                pp, pq, ps = world(self.parent[i], animated)
                p = pp + rotate(pq, ps*p)
                q = mul(pq, q)
                s = ps*s
            return p, q, s

        ids = {n.get("name"): i for i, n in enumerate(self.nodes)}
        bones, positions, rotations = [], [], []
        for src, dst in mapping.items():
            if src not in ids:
                continue
            i = ids[src]
            p, q, _ = world(i, False)
            if dst == "Hips":
                height = p[1]
                hip = np.broadcast_to(world(i, True)[0], (len(t), 3))
            if "Hand" in dst and dst[-1].isdigit():
                local = unit(np.asarray(self.nodes[i].get("rotation", [0, 0, 0, 1])))
                anim = unit(tracks.get((i, "rotation"), local))
                if np.all(abs(anim @ local) > 1-1e-9):
                    continue
            bones.append(dst)
            positions.append(p)
            delta = mul(world(i, True)[1], q*[-1, -1, -1, 1])
            rotations.append(np.broadcast_to(delta, (len(t), 4)))
        if "Hips" not in bones or height <= 0:
            raise ValueError("Map a standing pelvis above the origin to Hips")
        return dict(fps=fps, n=len(t), bones=bones, rest=np.array(positions)/height,
                    q=unit(np.stack(rotations, axis=1)), hip=hip/height)


def save(path, clips):
    def rounded(a):
        return (np.round(a, 4)+0.).tolist()
    out = {}
    for key, c in clips.items():
        out[key] = dict(c, rest=rounded(c["rest"]), q=rounded(c["q"].ravel()),
                        hip=rounded(c["hip"].ravel()))
    Path(path).write_text(json.dumps(out, separators=(",", ":"), allow_nan=False),
                          encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--map", type=Path, help="JSON from source name to actor name")
    parser.add_argument("--fps", type=int, choices=(24, 30), default=24)
    parser.add_argument("files", nargs="+", metavar="FILE")
    args = parser.parse_intermixed_args()
    if args.list:
        for file in args.files:
            g = GLB(file)
            for name, anim in g.animations.items():
                print(f"{name}\t{g.duration(anim):.3f}s")
    else:
        if len(args.files) < 3:
            parser.error("expected OUT.json IN.glb Source=target ...")
        out, source, *choices = args.files
        mapping = json.loads(args.map.read_text(encoding="utf8")) if args.map else UAL
        g = GLB(source)
        clips = {}
        for item in choices:
            src, dst = item.split("=", 1)
            clips[dst] = g.clip(src, mapping, args.fps)
        save(out, clips)

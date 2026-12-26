# Movement library

The Quaternius Universal Animation Library Standard packs 1 and 2 are CC0 1.0.
Pack 2 supplies Idle_Lantern_Loop and LayToIdle. All other source takes are from pack 1.

Use 24 fps. Frame numbers start at zero and include the end sample.
Pass [0, n-1] for a loop. Each loop repeats its first pose exactly (0 degrees).
Travel is net horizontal hip displacement in standing hip heights over the take,
including any shift into a chair. The actor uses horizontal offsets only with travel enabled.
A plant means the lowest skinned boot vertex is within 0.015 hip heights of the floor
on the reference body. Ranges include heel and toe contact and both endpoints.
These are contact windows, with no horizontal foot lock.

| Clip | Samples | Seconds | Loop | Travel | Left plant | Right plant | Source |
|---|---:|---:|---|---:|---|---|---|
| walk | 33 | 1.333 | yes | 0.0000 | 0-19, 31-32 | 0-3, 15-32 | Walk_Loop |
| idle | 61 | 2.500 | yes | 0.0000 | 0-60 | 0-60 | Idle_Loop |
| idleLantern | 61 | 2.500 | yes | 0.0000 | 0-60 | 0-60 | Idle_Lantern_Loop |
| idleTorch | 31 | 1.250 | yes | 0.0000 | 0-30 | 0-30 | Idle_Torch_Loop |
| run | 23 | 0.917 | yes | 0.0000 | 1-4 | 12-15 | Jog_Fwd_Loop |
| sitIdle | 41 | 1.667 | yes | 0.0000 | 0-40 | 0-40 | Sitting_Idle_Loop |
| sitDown | 32 | 1.292 | no | 0.2672 | 0-31 | 0-3, 10-31 | Sitting_Enter |
| pushDoor | 49 | 2.000 | no | 0.0000 | 0-48 | 0-48 | Interact |
| pickUp | 21 | 0.833 | no | 0.0000 | 0-20 | 0-20 | PickUp_Table |
| kneel | 126 | 5.208 | no | 0.0000 | 0-15, 27-43, 73-91, 104-125 | 0-109, 118-125 | Fixing_Kneeling |
| crouchWalk | 49 | 2.000 | yes | 0.0000 | 0-35, 47-48 | 0-6, 24, 34-48 | Crouch_Fwd_Loop |
| talk | 71 | 2.917 | yes | 0.0000 | 0-70 | 0-70 | Idle_Talking_Loop |
| lay | 38 | 1.542 | no | 0.1666 | 0-37 | 4-11, 31-37 | LayToIdle |
| walkLantern | 33 | 1.333 | yes | 0.0000 | 0-19, 31-32 | 0-3, 15-32 | Walk_Loop + Idle_Lantern_Loop |
| lookAround | 61 | 2.500 | yes | 0.0000 | 0-60 | 0-60 | Idle_Loop + yaw |
| torchIdle | 31 | 1.250 | yes | 0.0000 | 0-30 | 0-30 | Idle_Torch_Loop |

Walk in place. For forward motion, start with 1.29 hip heights per walk cycle
along +Z and tune to the terrain. The left foot leads at frame 0.
walkLantern uses both shoulder-to-finger chains of the lantern idle, timed to one stride.
The lantern belongs in the right hand. Interact frees the left hand for a single reach
and release at the door. Use the acting controls for the final handle contact.
lookAround adds a sinusoidal turn of up to 10 degrees at the chest and 44 at the head.
lay starts supine and rises to standing. kneel includes the rise.
The reference actor uses the torchIdle alias to compute rest alignment.

The hip heights include boot clearance measured on the reference body.
The jog keeps its flight phase and the kneeling pose adjusts the front shin.
Check floor and seat contacts again after changing proportions or footwear.

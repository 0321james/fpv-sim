# FPV Sim

A browser FPV quad simulator.

## Play

https://0321james.github.io/fpv-sim/

## Run

```sh
npm install
npm run dev
npm test
```

The dev server comes up at http://127.0.0.1:5173 unless Vite picks another port.

## Controls

- **W / S** — throttle. It holds where you leave it; it does not spring back to zero.
- **A / D** — yaw.
- **Arrow keys** — pitch and roll. Up arrow noses down.
- **Space** — arm. Arming is refused above a small throttle, and the OSD shows LOWER THROTTLE.
- **R** — reset.
- **M** — switch acro / angle.
- **C** — switch camera.
- **H** — hide the panel.
- **P** — pause.

Gamepad mode 2: left stick throttle/yaw, right stick pitch/roll, A arm, B reset, X mode, Y camera.

## Angle and acro

Angle is the stable default and self-levels when you release the stick. Acro is rate mode and holds attitude, which is how you actually fly FPV.

## Physics

The quad is a 6-DoF rigid body with spooling motors, quadratic drag, and voltage sag. Rates are Betaflight classic, and the mixer is airmode.

## Drone mesh

/Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/make_drone.py

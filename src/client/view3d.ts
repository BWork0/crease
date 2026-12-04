/** Camera angles in degrees: tilt (rotateX) and turn (rotateY). */
export type View3D = { rx: number; ry: number };

/** Like a sheet lying on a table, seen from a little to the left. */
export const DEFAULT_VIEW: View3D = { rx: 38, ry: -22 };

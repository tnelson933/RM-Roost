/** Geometry for the full-screen flyer (components/EventFlyer.tsx). Runs on the UI thread. */
export const MAX_ZOOM = 5;

export interface Size { width: number; height: number }

/** The largest size of `image` that fits inside `box`. */
export function fitInside(image: Size, box: Size): Size {
  const k = Math.min(box.width / image.width, box.height / image.height);
  return { width: image.width * k, height: image.height * k };
}

/** Keeps a zoomed picture's edge from being dragged inside the screen's edge. */
export function clampOffset(offset: number, pictureLength: number, screenLength: number, zoom: number): number {
  "worklet";
  const limit = Math.max(0, (pictureLength * zoom - screenLength) / 2);
  return Math.min(limit, Math.max(-limit, offset));
}

/** The offset that keeps the point under the fingers still while zooming. `focal` is from the screen's centre. */
export function zoomOffset(offset: number, focal: number, fromZoom: number, toZoom: number): number {
  "worklet";
  return focal - (focal - offset) * (toZoom / fromZoom);
}

/**
 * How much larger than its on-screen size to lay the picture out (it's scaled
 * back down to fit). iPhones decode a picture at its layout size, so without
 * this a zoomed flyer is blurry. Never more than the picture really has.
 */
export function sharpness(image: Size, fitted: Size, pixelRatio: number): number {
  return Math.min(MAX_ZOOM, Math.max(1, image.width / (fitted.width * pixelRatio)));
}

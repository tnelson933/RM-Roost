import { useEffect, useState } from "react";
import { Image } from "react-native";

export interface LoadedImage { uri: string; width: number; height: number }

/**
 * A picture once it's known to load, with its size; null while loading, when
 * there's no address, or when it fails. Lets a screen draw nothing at all
 * instead of an empty box. Change `attempt` (pull to refresh) to try again.
 */
export function useLoadedImage(uri: string | null, attempt = 0): LoadedImage | null {
  const [image, setImage] = useState<LoadedImage | null>(null);
  useEffect(() => {
    if (!uri) { setImage(null); return; }
    let cancelled = false;
    Image.getSize(
      uri,
      (width, height) => { if (!cancelled) setImage(width > 0 && height > 0 ? { uri, width, height } : null); },
      // A failed refresh keeps the picture already on screen.
      () => { if (!cancelled) setImage(shown => (shown?.uri === uri ? shown : null)); },
    );
    return () => { cancelled = true; };
  }, [uri, attempt]);
  return image?.uri === uri ? image : null;
}

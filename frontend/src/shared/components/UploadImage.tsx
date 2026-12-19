import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { articleUploadName } from "@aidapass/shared/articleImages";
import { ApiError } from "../api/api";
import { withMemberSession } from "../auth/session";

export type UploadReader = (src: string) => Promise<string>;
const ReaderContext = createContext<UploadReader | undefined>(undefined);
export const useUploadReader = () => useContext(ReaderContext);

// The editor, private reader and review desk use authenticated requests.
// The saved Markdown and the DOM's data-src always contain the original path.
export function authorImages(userId: string) {
  let disposed = false;
  const requests = new Set<AbortController>();
  const urls = new Map<string, string | Promise<string>>();
  const read: UploadReader = async (src) => {
    if (!articleUploadName(src)) return src;
    if (disposed) return "data:,";
    const previous = urls.get(src);
    if (previous) return previous;
    const controller = new AbortController();
    const { signal } = controller;
    requests.add(controller);
    const timer = setTimeout(() => controller.abort(), 15000);
    const pending = withMemberSession(userId, async (headers) => {
      const res = await fetch(src, {
        headers,
        mode: "same-origin",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal,
      });
      // A late 401 from a discarded preview must not sign out a new session.
      if (signal.aborted) return "data:,";
      if (
        !res.ok ||
        !/^image\/(jpeg|png|webp|gif)$/.test(
          res.headers.get("content-type") ?? "",
        )
      )
        throw new ApiError(res.status, "无法读取图片。");
      const blob = await res.blob();
      if (signal.aborted) return "data:,";
      const url = URL.createObjectURL(blob);
      urls.set(src, url);
      return url;
    })
      .catch(() => "data:,")
      .finally(() => {
        clearTimeout(timer);
        requests.delete(controller);
        if (urls.get(src) === pending) urls.delete(src);
      });
    urls.set(src, pending);
    return pending;
  };
  return {
    read,
    dispose() {
      disposed = true;
      for (const request of requests) request.abort();
      requests.clear();
      for (const url of urls.values())
        if (typeof url === "string") URL.revokeObjectURL(url);
      urls.clear();
    },
  };
}

export function AuthorImages({
  userId,
  children,
}: {
  userId: string | null;
  children: ReactNode;
}) {
  const images = useMemo(
    () => (userId ? authorImages(userId) : null),
    [userId],
  );
  useEffect(() => () => images?.dispose(), [images]);
  return (
    <ReaderContext.Provider value={images?.read}>
      {children}
    </ReaderContext.Provider>
  );
}

export function UploadImage({ src, ...props }: ComponentProps<"img">) {
  const read = useUploadReader();
  const path = read && src && articleUploadName(src) ? src : null;
  const [loaded, setLoaded] = useState<{
    path: string;
    read: UploadReader;
    url: string;
  }>();
  useEffect(() => {
    if (!path || !read) return;
    let active = true;
    void read(path).then((url) => {
      if (active) setLoaded({ path, read, url });
    });
    return () => {
      active = false;
    };
  }, [path, read]);
  const url =
    loaded?.path === path && loaded.read === read ? loaded.url : undefined;
  return <img {...props} src={path ? url : src} />;
}

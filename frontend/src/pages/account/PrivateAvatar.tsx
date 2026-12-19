import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Check, UserRound } from "lucide-react";
import {
  PALETTE,
  avatarKey,
  refreshCloudProfile,
  useCloudUser,
} from "../../shared/auth/useCloudUser";
import { confirmAccount } from "../../shared/auth/session";
import { avatarInk } from "../../shared/auth/avatarInk";
import type { Profile } from "../../shared/api/profile";
import { accountAvatar } from "../../shared/components/AvatarButton";

const formats = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
]);
const colorNames = ["蓝色", "深灰", "红色", "琥珀色", "青绿", "紫色"];

type Draft = File | string | null;
type Props = {
  userId: string;
  onClose: () => void;
  publicProfile?: Profile | null;
};

// Never upload the private image to the public article/profile asset endpoint.
export async function savePrivateAvatar(
  userId: string,
  draft: Draft,
  active: () => boolean,
) {
  let value: string | null;
  if (!(draft instanceof File)) {
    if (draft && !PALETTE.includes(draft)) throw new Error("无效的头像颜色。");
    value = draft;
  } else {
    if (!formats.has(draft.type) || !draft.size || draft.size > 2 * 1024 * 1024)
      throw new Error("无效的头像图片。");
    value = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(draft);
    });
  }
  await confirmAccount(userId);
  if (!active()) throw new Error("已取消。");
  const key = avatarKey(userId);
  if (value) localStorage.setItem(key, value);
  else localStorage.removeItem(key);
}

export function PrivateAvatar(props: Props) {
  const { user } = useCloudUser();
  return user?.id === props.userId ? (
    <AvatarEditor key={props.userId} {...props} />
  ) : null;
}

function AvatarEditor({ userId, onClose, publicProfile }: Props) {
  const account = useCloudUser();
  const { profile } = account;
  const fileInput = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const [draft, setDraft] = useState<Draft>();
  const [preview, setPreview] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const { color, initial, image } = accountAvatar(
    account,
    publicProfile,
    draft === undefined
      ? undefined
      : {
          image: preview,
          color: draft instanceof File ? profile?.avatarColor : draft,
        },
  );
  const hasPhoto = draft === undefined ? !!account.avatarUrl : !!preview;

  function change(draft: Draft, url?: string) {
    setError("");
    setPreview(url);
    setDraft(draft);
  }

  async function pick(file: File) {
    if (!formats.has(file.type) || !file.size || file.size > 2 * 1024 * 1024) {
      setError("请选择 2 MB 以内的 PNG、JPG 或 WebP 图片。");
      return;
    }
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (active.current) change(file, url);
      else URL.revokeObjectURL(url);
    } catch {
      URL.revokeObjectURL(url);
      setError("无法读取这张图片，请换一张。");
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft === undefined || busy) return;
    setError("");
    setBusy(true);
    try {
      await savePrivateAvatar(userId, draft, () => active.current);
      if (active.current) {
        refreshCloudProfile();
        onClose();
      }
    } catch {
      setError("保存失败，请检查账号状态和浏览器存储空间。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="ac-private-avatar" onSubmit={save} aria-busy={busy}>
      <div className="ac-photo">
        <div
          className="ac-photo-preview"
          style={{ backgroundColor: color, color: avatarInk(color) }}
        >
          {initial === "?" ? (
            <UserRound size={28} aria-hidden="true" />
          ) : (
            initial
          )}
          {image && (
            <img
              key={image}
              src={image}
              alt="私人头像预览"
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
            />
          )}
        </div>
        <div className="ac-photo-tools">
          <input
            hidden
            type="file"
            ref={fileInput}
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={({ currentTarget }) => {
              const file = currentTarget.files?.[0];
              currentTarget.value = "";
              if (file) void pick(file);
            }}
          />
          <button
            className="ap-secondary"
            type="button"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            {hasPhoto ? "更换图片" : "上传图片"}
          </button>
          <button
            className="ap-secondary"
            type="button"
            disabled={
              busy ||
              draft === null ||
              (!hasPhoto && !profile?.avatarColor && !draft)
            }
            onClick={() => change(null)}
          >
            恢复默认
          </button>
        </div>
      </div>
      <p className="ac-note">
        仅保存在此浏览器，不影响公开主页。支持 PNG、JPG、WebP，最大 2 MB。
      </p>
      <div className="ac-swatches" role="group" aria-label="纯色头像">
        {PALETTE.map((hex, index) => {
          const selected = !image && color.toUpperCase() === hex;
          return (
            <button
              key={hex}
              type="button"
              aria-pressed={selected}
              aria-label={colorNames[index]}
              disabled={busy}
              onClick={() => change(hex)}
            >
              <span style={{ backgroundColor: hex, color: avatarInk(hex) }}>
                {selected && <Check size={16} aria-hidden="true" />}
              </span>
            </button>
          );
        })}
      </div>
      <p className="ac-note">
        {draft === null
          ? "保存后，顶栏将优先使用公开头像。"
          : "选用纯色后，保存时会替换原来的图片。"}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="ac-actions">
        <button
          type="button"
          className="ap-secondary"
          disabled={busy}
          onClick={onClose}
        >
          取消
        </button>
        <button className="ap-primary" disabled={busy || draft === undefined}>
          {busy ? "处理中…" : "保存头像"}
        </button>
      </div>
    </form>
  );
}

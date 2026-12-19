import { useEffect, useRef, useState } from "react";
import { Camera, Check, X } from "lucide-react";
import type { Profile, ProfileChange } from "../../shared/api/profile";
import { avatarInk } from "../../shared/auth/avatarInk";

const swatches = [
  ["钴蓝", "#1D4ED8"],
  ["墨蓝", "#0F172A"],
  ["绛红", "#B4232A"],
  ["深金", "#875814"],
  ["松绿", "#2F6F62"],
  ["紫罗兰", "#5B3FA8"],
];
const axes = [
  ["协作偏好", ["I", "独立"], ["C", "协作"]],
  ["AI 用法", ["A", "应用"], ["D", "开发"]],
  ["创作方向", ["T", "实体"], ["V", "虚拟"]],
  ["使用感受", ["E", "安心"], ["W", "忧虑"]],
] as const;

// Decode locally and re-encode only the cropped pixels. Never publish the original
// file, its embedded location, or the signed URL of a private account image.
async function publicAvatar(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 8 * 1024 * 1024
  )
    throw new Error("请选择 8 MB 以内的 JPG、PNG 或 WebP 图片。");
  const image = await createImageBitmap(file);
  try {
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("浏览器暂时无法处理这张图片。");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 256, 256);
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    image.close();
  }
}

export function ProfileAvatar({
  value,
}: {
  value: Pick<Profile, "nickname" | "avatar" | "avatarColor">;
}) {
  const color = value.avatarColor || "#1D4ED8";
  return (
    <div
      className="pf-avatar"
      aria-hidden="true"
      style={{ backgroundColor: color, color: avatarInk(color) }}
    >
      {value.avatar ? (
        <img src={value.avatar} alt="" />
      ) : (
        (Array.from(value.nickname.trim())[0] || "A").toUpperCase()
      )}
    </div>
  );
}

export function EditProfile({
  profile,
  busy,
  save,
  close,
}: {
  profile: Profile;
  busy: boolean;
  save: (change: ProfileChange) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [nickname, name] = useState(profile.nickname);
  const [bio, describe] = useState(profile.bio);
  const [plate, setPlate] = useState(profile.plate);
  const [visible, setVisible] = useState(!!profile.plateVisible);
  const [avatar, photo] = useState(profile.avatar);
  const [avatarColor, tint] = useState(profile.avatarColor || "#1D4ED8");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  const pending = busy || reading;
  async function choose(picked: File) {
    setError("");
    setReading(true);
    try {
      photo(await publicAvatar(picked));
    } catch (e) {
      setError(
        e instanceof DOMException
          ? "图片无法读取，请换一张再试。"
          : (e as Error).message,
      );
    } finally {
      setReading(false);
    }
  }
  return (
    <dialog
      className="pf-dialog"
      ref={dialog}
      aria-labelledby="pf-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (pending) return;
          setError("");
          if (!nickname.trim() || /\S+@\S+/.test(nickname))
            return setError("请填写公开昵称，不要使用邮箱地址。");
          try {
            await save({
              nickname: nickname.trim(),
              bio: bio.trim(),
              avatar,
              avatarColor,
              plate,
              plateVisible: !!plate && visible,
            });
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <header>
          <h2 id="pf-title">编辑资料</h2>
          <button
            type="button"
            aria-label="关闭"
            className="pf-quiet"
            onClick={close}
            disabled={busy}
          >
            <X size={20} />
          </button>
        </header>
        <fieldset disabled={pending}>
          <div className="pf-photo">
            <ProfileAvatar value={{ nickname, avatar, avatarColor }} />
            <div>
              <input
                type="file"
                ref={file}
                hidden
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  e.target.value = "";
                  if (chosen) void choose(chosen);
                }}
              />
              <div className="pf-actions">
                <button
                  type="button"
                  className="pf-quiet"
                  onClick={() => file.current?.click()}
                >
                  <Camera size={17} />
                  {reading ? "正在处理…" : "更换公开头像"}
                </button>
                {avatar && (
                  <button
                    className="pf-quiet"
                    type="button"
                    onClick={() => photo(null)}
                  >
                    移除
                  </button>
                )}
              </div>
              {!avatar && (
                <div className="pf-swatches" role="group" aria-label="头像底色">
                  {swatches.map(([label, color]) => (
                    <button
                      key={color}
                      type="button"
                      aria-pressed={color === avatarColor}
                      aria-label={label}
                      onClick={() => tint(color)}
                    >
                      <span style={{ backgroundColor: color }}>
                        {color === avatarColor && <Check size={15} />}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <label className="pf-field">
            公开昵称
            <input
              required
              maxLength={20}
              value={nickname}
              onChange={(e) => name(e.target.value)}
              autoComplete="off"
            />
          </label>
          <label className="pf-field">
            {profile.bioVisible === false
              ? "个人介绍（仅自己可见）"
              : "个人介绍"}
            <span>{bio.length} / 100</span>
            <textarea
              value={bio}
              maxLength={100}
              rows={2}
              placeholder="最近在做什么？"
              onChange={(e) => describe(e.target.value)}
            />
          </label>
          <div className="pf-plate-head">
            <h3>极客铭牌</h3>
            {plate && (
              <span className="ap-plate" aria-live="polite">
                {plate}
              </span>
            )}
            <button
              type="button"
              className="pf-quiet"
              onClick={() => {
                setPlate(plate ? null : "IDTE");
                setVisible(false);
              }}
            >
              {plate ? "移除铭牌" : "添加铭牌"}
            </button>
          </div>
          {plate ? (
            <>
              <div className="pf-axes">
                {axes.map(([axis, ...options], i) => (
                  <fieldset key={axis}>
                    <legend>{axis}</legend>
                    {options.map(([letter, label]) => (
                      <label key={letter}>
                        <input
                          type="radio"
                          name={axis}
                          checked={plate[i] === letter}
                          onChange={() =>
                            setPlate(
                              plate.slice(0, i) + letter + plate.slice(i + 1),
                            )
                          }
                        />
                        <span>
                          <b>{letter}</b>
                          {label}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                ))}
              </div>
              <label className="pf-check">
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={(e) => setVisible(e.target.checked)}
                />
                在主页和帖子署名中显示铭牌
              </label>
            </>
          ) : (
            <p>可选。用四个字母表达你的创作偏好，随时可以隐藏。</p>
          )}
        </fieldset>
        <footer>
          {error && <p role="alert">{error}</p>}
          <div className="pf-actions">
            <button
              type="button"
              className="ap-secondary"
              onClick={close}
              disabled={busy}
            >
              取消
            </button>
            <button className="ap-primary" type="submit" disabled={pending}>
              {busy ? "保存中…" : "保存资料"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}

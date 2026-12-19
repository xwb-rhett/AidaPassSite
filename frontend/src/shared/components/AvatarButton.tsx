import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import {
  type CloudUserState,
  defaultAvatarColor,
  useCloudUser,
} from "../auth/useCloudUser";
import { profileEvent, type Profile } from "../api/profile";
import { avatarInk } from "../auth/avatarInk";

// Only the signed-in header and its private settings preview can use this fallback.
export function accountAvatar(
  { user, profile, avatarUrl }: CloudUserState,
  publicCard?: Profile | null,
  preview?: { color?: string | null; image?: string },
) {
  const privateColor = preview ? preview.color : profile?.avatarColor;
  const privateImage = preview ? preview.image : avatarUrl;
  const name =
    publicCard?.nickname?.trim() ||
    user?.name?.trim() ||
    user?.email?.trim() ||
    "?";
  return {
    initial: Array.from(name)[0].toUpperCase(),
    color:
      privateColor ||
      publicCard?.avatarColor ||
      (publicCard ? "#1D4ED8" : defaultAvatarColor(user?.id || "")),
    image: privateImage || (privateColor ? null : publicCard?.avatar || null),
  };
}

/* ============================================================
   右上角圆形按钮
   - 未登录：圆形「登录」，点进 /login.html
   - 已登录：显示用户头像，没有图片时显示首字
   点击头像进入个人主页，账号设置在主页中
   ============================================================ */
export function AvatarButton() {
  const account = useCloudUser();
  const { ready, user } = account;
  const [card, setCard] = useState<{
    userId: string;
    profile: Profile | null;
  }>();
  const userId = user?.id;
  useEffect(() => {
    if (!userId) {
      setCard(undefined);
      return;
    }
    function update(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (detail.userId !== userId) return;
      setCard(detail);
    }
    window.addEventListener(profileEvent, update);
    return () => window.removeEventListener(profileEvent, update);
  }, [userId]);

  /* 首帧没准备好时先占住位置，避免顶栏跳动 */
  if (!ready) {
    return <span className="block w-10 h-10 shrink-0" aria-hidden="true" />;
  }

  if (!user) {
    return (
      <a
        href={
          account.issue
            ? "/login.html?next=profile&reauth=1"
            : "/login.html?next=profile"
        }
        aria-label="登录"
        title="登录 / 我的账号"
        className="grid place-items-center w-10 h-10 rounded-full border border-[#0F172A]/20 text-[#273449] shrink-0 transition-colors duration-150 hover:border-[#1D4ED8] hover:text-[#1D4ED8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
      >
        <span className="text-[11px] font-medium leading-none tracking-tight">
          登录
        </span>
      </a>
    );
  }

  const publicCard = card?.userId === user.id ? card.profile : account.card;
  const { color: bg, image, initial } = accountAvatar(account, publicCard);

  return (
    <a
      href="/profile"
      aria-label="我的主页"
      title="我的主页"
      className="relative grid place-items-center w-10 h-10 rounded-full shrink-0 overflow-hidden transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
      style={{ backgroundColor: bg }}
    >
      <span
        className="text-[14px] font-semibold leading-none select-none"
        style={{ color: avatarInk(bg) }}
      >
        {initial === "?" ? <UserRound size={18} aria-hidden="true" /> : initial}
      </span>
      {image ? (
        <img
          key={image}
          src={image}
          referrerPolicy="no-referrer"
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = "none";
          }}
        />
      ) : null}
    </a>
  );
}

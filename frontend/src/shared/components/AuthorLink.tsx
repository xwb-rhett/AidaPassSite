import { type ReactNode, useState } from "react";
import { Link } from "../../App";
import { avatarInk } from "../auth/avatarInk";
import type { PublishedArticle } from "@aidapass/shared/types";
import "./authorLink.css";

type Byline = Pick<
  PublishedArticle,
  | "profileId"
  | "author"
  | "authorPlate"
  | "authorAvatar"
  | "authorAvatarVersion"
  | "authorColor"
>;

function Avatar({ item, id }: { item: Byline; id: string }) {
  const version = item.authorAvatarVersion;
  const src =
    "/api/profiles/" +
    id +
    "/avatar" +
    (version ? "?v=" + encodeURIComponent(version) : "");
  const [failed, setFailed] = useState(false);
  return (
    <span
      className="ap-author-avatar"
      aria-hidden="true"
      style={{
        backgroundColor: item.authorColor || undefined,
        color: avatarInk(item.authorColor),
      }}
    >
      {Array.from(item.author)[0]}
      {item.authorAvatar && !failed && (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      )}
    </span>
  );
}

// Only a server-issued public profile ID can link an author to a page.
export function AuthorLink({
  item,
  avatar = false,
  children,
}: {
  item: Byline;
  avatar?: boolean;
  children?: ReactNode;
}) {
  if (!item.profileId) return <span>{item.author}</span>;
  const id = encodeURIComponent(item.profileId);
  return (
    <Link className="ap-author" to={"/u/" + id}>
      {avatar && (
        <Avatar key={id + ":" + item.authorAvatarVersion} id={id} item={item} />
      )}
      <span className="ap-author-name">{item.author}</span>
      <span className="sr-only">的个人主页</span>
      {avatar && item.authorPlate && (
        <span className="ap-plate">{item.authorPlate}</span>
      )}
      {children}
    </Link>
  );
}

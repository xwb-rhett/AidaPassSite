import type { ArticleRole } from "@aidapass/shared/articlePolicy";
import { withMemberSession } from "../auth/session";
import { clearArticleEdits } from "../../pages/write/articleEdits";
import type { PublishedArticle } from "@aidapass/shared/types";
import { api } from "./api";

export type Profile = {
  id: string;
  nickname: string;
  bio: string;
  avatar: string | null;
  avatarColor: string | null;
  plate: string | null;
  plateVisible?: boolean;
  bioVisible?: boolean;
  listVisible?: boolean;
  pinnedId: string | null;
};
export type ProfileArticle = Omit<PublishedArticle, "body">;
export type { ArticleRole };
export type ManagedArticle = ProfileArticle & {
  state: "published" | "private" | "draft" | "trashed" | "pending" | "rejected";
  reviewNote?: string | null;
  hasPublishedVersion?: boolean;
  visibility: "public" | "private";
  version: number;
  updatedAt: string;
  commentsEnabled: boolean;
  previousState?: "published" | "private" | "draft" | null;
};
export type ManagedDetail = ManagedArticle & { body: string };
export type ProfilePageData = {
  profile: Profile;
  articles: ProfileArticle[];
  managed?: ManagedArticle[];
};
export type ProfileChange = Partial<Omit<Profile, "id">>;
export type ArticleChange = { version: number } & (
  | {
      action:
        "private" | "public" | "withdraw" | "republish" | "trash" | "restore";
    }
  | { action: "comments"; commentsEnabled: boolean }
  | ({
      action: "edit";
      consent: boolean;
      visibility?: "private" | "public";
      commentsEnabled?: boolean;
      publish?: boolean;
      author?: string;
    } & Pick<
      PublishedArticle,
      "section" | "title" | "body" | "tag" | "cover" | "summary"
    >)
);

export async function memberApi<T>(
  userId: string,
  path:
    | "/profile"
    | "/profile/card"
    | "/profile/export"
    | "/articles"
    | `/profile/articles/${string}`
    | `/articles/${string}/comments`
    | `/articles/${string}/comments/${string}`,
  options: Pick<RequestInit, "method" | "body"> = {},
): Promise<T> {
  return withMemberSession(userId, (headers) =>
    api<T>(path, { ...options, headers, cache: "no-store" }),
  );
}

export const profileEvent = "aidapass:profile-updated";
async function myProfile(userId: string, changes?: ProfileChange) {
  const data = await memberApi<ProfilePageData>(userId, "/profile", {
    ...(changes && { method: "PUT", body: JSON.stringify(changes) }),
  });
  window.dispatchEvent(
    new CustomEvent(profileEvent, {
      detail: { userId, profile: data.profile },
    }),
  );
  return data;
}

export const getMyProfile = (userId: string) => myProfile(userId);
export const exportProfile = (userId: string) =>
  memberApi<{ profile: Profile; articles: PublishedArticle[] }>(
    userId,
    "/profile/export",
  );
export const updateProfile = (userId: string, changes: ProfileChange) =>
  myProfile(userId, changes);
export const getPublicProfile = (id: string) =>
  api<ProfilePageData>("/profiles/" + encodeURIComponent(id));
export const getMyCard = async (userId: string) =>
  memberApi<{ profile: Profile | null; articleRole: ArticleRole }>(
    userId,
    "/profile/card",
  );

const managementPath = (id: string) =>
  `/profile/articles/${encodeURIComponent(id)}` as const;
export function getManagedArticle(userId: string, id: string) {
  return memberApi<ManagedDetail>(userId, managementPath(id));
}
export async function changeManagedArticle(
  userId: string,
  id: string,
  change: ArticleChange,
) {
  const result = await memberApi<ManagedDetail>(userId, managementPath(id), {
    method: "PATCH",
    body: JSON.stringify(change),
  });
  window.dispatchEvent(new Event("aidapass:articles-changed"));
  return result;
}
export async function deleteManagedArticle(
  userId: string,
  id: string,
  version: number,
) {
  await memberApi<{ ok: true }>(userId, managementPath(id), {
    method: "DELETE",
    body: JSON.stringify({ version }),
  });
  clearArticleEdits(userId, id);
  window.dispatchEvent(new Event("aidapass:articles-changed"));
}

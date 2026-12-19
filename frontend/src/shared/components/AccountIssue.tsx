import { refreshCloudProfile } from "../auth/useCloudUser";

export function AccountIssue({
  issue,
  next = "profile",
}: {
  issue: string;
  next?: "account" | "profile";
}) {
  return (
    <div className="ap-state" role="alert">
      <p>{issue}</p>
      <button className="ap-secondary" onClick={refreshCloudProfile}>
        重试
      </button>
      <a className="ap-primary" href={"/login.html?next=" + next + "&reauth=1"}>
        重新登录
      </a>
    </div>
  );
}

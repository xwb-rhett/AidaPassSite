import { Edition } from "../site/Edition";
import { signals } from "../../data/brandContent";
import { Article, PublishedArticleView } from "../site/ContentViews";

export function FrontlinePage({ id }: { id?: string }) {
  if (!id) return <Edition section="news" />;
  const item = signals.find((entry) => entry.id === id);
  if (item) return <Article item={item} base="/news" />;
  return <PublishedArticleView id={id} section="news" />;
}

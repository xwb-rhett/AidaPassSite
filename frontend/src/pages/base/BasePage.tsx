import { Edition } from "../site/Edition";
import { playbooks } from "../../data/brandContent";
import { Article, PublishedArticleView } from "../site/ContentViews";

export function BasePage({ id }: { id?: string }) {
  if (!id) return <Edition section="literacy" />;
  const item = playbooks.find((entry) => entry.id === id);
  if (item) return <Article item={item} base="/literacy" />;
  return <PublishedArticleView id={id} section="literacy" />;
}

import type { Mode } from "./AbilityChoices";

export type Dimension = {
  id: string;
  name: string;
  score: number;
  count: number;
  objective?: number;
  sjt?: number;
};

function highlight(dimensions: Dimension[]) {
  const high = Math.max(...dimensions.map((d) => d.score));
  const leaders = dimensions.filter((d) => d.score === high);
  if (leaders.length === dimensions.length) {
    if (high === 100) return "这次五个维度的题目你都答对了。";
    if (!high) return "这次作答还看不出优势，可以先从下面的练习开始。";
    return "这次五个维度得分相同，可以挑一个常用的场景多试几次。";
  }
  const areas = leaders.map((d) => "「" + d.name + "」").join("、");
  return "这次" + areas + (leaders.length > 1 ? "并列最高。" : "得分最高。");
}

export function AbilityPortrait({
  mode,
  dimensions,
  label,
  total,
}: {
  mode: Mode;
  dimensions: Dimension[];
  label: string;
  total?: number;
}) {
  if (mode === "quick") {
    return (
      <>
        <h2>简版画像</h2>
        <p>{highlight(dimensions)}每个维度仅两道题，结果仅供初步参考。</p>
      </>
    );
  }
  return (
    <>
      <h2>完整画像 · {label}</h2>
      <p>
        {label === "均衡实践者"
          ? "五个维度都达到 60 分，最高分与最低分相差不超过 15 分。"
          : label === "能力探索者"
            ? "这次作答还不足以确定单一优势，可以结合各维得分和题目解析了解自己的表现。"
            : highlight(dimensions) +
              "该维度达到 60 分，且领先第二名至少 10 分。"}
      </p>
      {typeof total === "number" && (
        <p>
          五维综合得分 <strong>{Math.round(total)}</strong> / 100
        </p>
      )}
    </>
  );
}

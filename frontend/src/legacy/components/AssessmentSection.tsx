import { useEffect } from "react";
import { useSite } from "../../App";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, RotateCcw } from "lucide-react";
import {
  ASSESSMENT_QUESTIONS,
  ArchetypeId,
  CourseModule,
  LITERACY_COURSES,
  PORTRAIT_RECOMMENDATIONS,
  computeDimensionMastery,
} from "@aidapass/shared/catalog";
import { LiteracyRadarDashboard } from "./LiteracyRadarDashboard";

interface AssessmentSectionProps {
  enrolledIds: string[];
  onToggleEnroll: (courseId: string) => void;
  onSelectCourseDetail: (course: CourseModule) => void;
  onPortraitChange?: (recommendedCourseIds: string[]) => void;
  onOpenLiteracy?: () => void;
}

export function AssessmentSection({
  enrolledIds,
  onToggleEnroll,
  onSelectCourseDetail,
  onPortraitChange,
  onOpenLiteracy,
}: AssessmentSectionProps) {
  const { me, save, busy, catalog } = useSite();
  const ASSESSMENT_QUESTIONS = catalog.assessment.questions;
  const LITERACY_COURSES = catalog.courses;
  useEffect(() => {
    setCurrentStep(me.assessment.step);
    setCompleted(me.assessment.completed);
    setAnswers(
      Object.fromEntries(
        ASSESSMENT_QUESTIONS.flatMap((q) => {
          const o = q.options.find((o) => o.id === me.assessment.answers[q.id]);
          return o ? [[q.id, o.archetype]] : [];
        }),
      ),
    );
  }, [me.assessment]);
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, ArchetypeId>>({});
  const [completed, setCompleted] = useState(false);

  const totalQuestions = ASSESSMENT_QUESTIONS.length;
  const activeQuestion = ASSESSMENT_QUESTIONS[currentStep];
  const answeredCount = Object.keys(answers).length;

  const tally = useMemo(() => {
    const counts: Record<ArchetypeId, number> = {
      thinker: 0,
      creator: 0,
      organizer: 0,
    };
    Object.values(answers).forEach((arch) => {
      counts[arch] += 1;
    });
    return counts;
  }, [answers]);

  const dominantArchetype: ArchetypeId = useMemo(() => {
    const entries = Object.entries(tally) as [ArchetypeId, number][];
    entries.sort((a, b) => b[1] - a[1]);
    return entries[0][0];
  }, [tally]);

  const portrait = PORTRAIT_RECOMMENDATIONS[dominantArchetype];

  const dimensionMastery = useMemo(
    () => computeDimensionMastery(answers, [], []),
    [answers, enrolledIds, completed, portrait],
  );

  const recommendedCourses = useMemo(
    () =>
      LITERACY_COURSES.filter((course) =>
        portrait.recommendedCourseIds.includes(course.id),
      ),
    [portrait],
  );

  const handleChooseOption = async (
    questionId: string,
    archetype: ArchetypeId,
  ) => {
    if (busy) return;
    const q = ASSESSMENT_QUESTIONS.find((q) => q.id === questionId)!;
    const option = q.options.find((o) => o.archetype === archetype)!;
    await save((s) => ({
      ...s,
      assessment: {
        answers: { ...s.assessment.answers, [questionId]: option.id },
        step: Math.min(currentStep + 1, totalQuestions - 1),
        completed: currentStep === totalQuestions - 1,
      },
    }));
  };
  const handleReset = () => {
    void save((s) => ({
      ...s,
      assessment: { answers: {}, step: 0, completed: false },
    }));
  };

  const handleViewCourseInLiteracy = (course: CourseModule) => {
    onSelectCourseDetail(course);
    if (onOpenLiteracy) {
      onOpenLiteracy();
    }
  };

  return (
    <section id="assessment" className="border-b border-[#0F172A]/15 bg-white">
      <div className="max-w-[1400px] mx-auto border-x border-[#0F172A]/15">
        <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-[#0F172A]/15 items-stretch">
          {/* Left Bay: Minimal Focused Quiz / Portrait */}
          <div className="xl:col-span-6 p-8 sm:p-10 lg:p-12 flex flex-col justify-between bg-white">
            {!completed ? (
              <div>
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#0F172A]/10">
                  <div className="text-[12px] font-mono text-[#1D4ED8]">
                    AI 能力测评 · Q{activeQuestion.index} / 0{totalQuestions}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {currentStep > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentStep((s) => Math.max(0, s - 1))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>上一题</span>
                      </button>
                    )}
                    {answeredCount > 0 && (
                      <button
                        type="button"
                        onClick={handleReset}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#475569] hover:text-[#DC2626] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>重置</span>
                      </button>
                    )}
                  </div>
                </div>

                <h2 className="mt-7 font-display text-[22px] sm:text-[25px] font-bold text-[#0F172A] leading-snug">
                  {activeQuestion.question}
                </h2>

                <div className="mt-6 space-y-3">
                  {activeQuestion.options.map((opt) => {
                    const selected =
                      answers[activeQuestion.id] === opt.archetype;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          handleChooseOption(activeQuestion.id, opt.archetype)
                        }
                        className={`w-full text-left px-5 py-4 rounded-sm border transition-colors cursor-pointer flex items-center justify-between gap-4 ${
                          selected
                            ? "border-[#1D4ED8] bg-[#EFF4FF]"
                            : "border-[#0F172A]/12 bg-white hover:border-[#1D4ED8] hover:bg-[#F4F6FA]/60"
                        }`}
                      >
                        <span className="text-[14px] font-medium text-[#0F172A]">
                          {opt.label}
                        </span>
                        <ArrowRight
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            selected ? "text-[#1D4ED8]" : "text-[#475569]/60"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="p-6 bg-[#0F172A] text-white rounded-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-mono text-[#F59E0B]">
                      {portrait.badgeText} · {portrait.recommendedCompute}
                    </span>
                    <button
                      type="button"
                      onClick={handleReset}
                      className="inline-flex items-center gap-1 text-[12px] text-white/75 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>重测</span>
                    </button>
                  </div>

                  <h3 className="mt-2 font-display text-[22px] font-bold text-white">
                    {portrait.headline}
                  </h3>
                  <p className="mt-2.5 text-[14px] leading-relaxed text-white/80">
                    {portrait.summary}
                  </p>
                </div>

                <div>
                  <div className="text-[12px] font-mono text-[#475569] mb-3">
                    推荐学习路径（来自 02 基地）
                  </div>
                  <div className="divide-y divide-[#0F172A]/12 border border-[#0F172A]/12">
                    {recommendedCourses.map((course) => {
                      const enrolled = enrolledIds.includes(course.id);
                      return (
                        <div
                          key={course.id}
                          className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-display text-[15px] font-semibold text-[#0F172A]">
                              {course.title}
                            </div>
                            <div className="mt-0.5 text-[12px] text-[#475569]">
                              {course.track} · {course.duration}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleViewCourseInLiteracy(course)}
                              className="px-3 py-1.5 text-[12px] font-medium text-[#0F172A] hover:text-[#1D4ED8] border border-[#0F172A]/15 rounded-sm cursor-pointer"
                            >
                              大纲
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleEnroll(course.id)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-sm text-[12px] font-medium transition-colors cursor-pointer ${
                                enrolled
                                  ? "bg-[#EFF4FF] text-[#1D4ED8]"
                                  : "bg-[#1D4ED8] text-white hover:bg-[#0F172A]"
                              }`}
                            >
                              {enrolled && <Check className="w-3.5 h-3.5" />}
                              <span>{enrolled ? "已加入" : "加入"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Bay: Live D3 Radar */}
          <div className="xl:col-span-6">
            <LiteracyRadarDashboard
              dimensions={dimensionMastery}
              answeredCount={answeredCount}
              totalQuestions={totalQuestions}
              completed={completed}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

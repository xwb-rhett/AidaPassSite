import type {
  NewsArticle,
  CourseModule,
  GearProduct,
  ComputeTier,
  AssessmentQuestion,
  PortraitRecommendation,
  ArchetypeId,
} from "./catalog";
export type Catalog = {
  news: NewsArticle[];
  courses: CourseModule[];
  gear: GearProduct[];
  tiers: ComputeTier[];
  assessment: {
    questions: AssessmentQuestion[];
    recommendations: Record<ArchetypeId, PortraitRecommendation>;
  };
};
export type VisitorState = {
  revision: number;
  assessment: {
    answers: Record<string, string>;
    step: number;
    completed: boolean;
  };
  learning: Record<string, "selected" | "learning" | "completed">;
  bag: { productId: string; quantity: number }[];
  recommendation: PortraitRecommendation | null;
};
export type ServiceRequest = {
  id: string;
  kind: "compute" | "inquiry";
  status: "pending";
  createdAt: string;
  details: Record<string, any>;
};

export type ArticleSection = "news" | "literacy";

export type PublishedArticle = {
  id: string;
  commentsEnabled?: boolean;
  updatedAt?: string;
  section: ArticleSection;
  title: string;
  summary: string;
  body: string;
  tag: string;
  cover: string | null;
  author: string;
  profileId?: string | null;
  authorPlate?: string | null;
  authorAvatar?: boolean;
  authorAvatarVersion?: string | null;
  authorColor?: string | null;
  createdAt: string;
};

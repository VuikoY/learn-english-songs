import DailyPlanCard from "@/components/DailyPlanCard";
import RecommendedCourseCard from "@/components/courses/RecommendedCourseCard";

export default function LearningPageSidebar({ side }: { side: "left" | "right" }) {
  return side === "left"
    ? <aside className="hidden min-w-0 content-start gap-3 xl:col-start-1 xl:row-start-1 xl:grid"><DailyPlanCard /></aside>
    : <><aside className="hidden min-w-0 content-start gap-3 xl:col-start-3 xl:row-start-1 xl:grid"><RecommendedCourseCard /></aside><div className="min-w-0 xl:hidden"><RecommendedCourseCard /></div></>;
}

import { redirect } from "next/navigation";

// 전체 기록은 "내가 쓴 기록"(달력 화면)으로 합쳤다. 옛 주소는 그쪽으로 보낸다.
export default function EntriesPage() {
  redirect("/notes/mine");
}

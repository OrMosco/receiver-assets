import cover from "@/assets/receiver-newspaper-guide.webp";
import { GuideArticle, guideMetadata } from "@/components/guide-article";
import { receiverNoticeGuide as guide } from "@/lib/receiver-notice-guide";

export const metadata = guideMetadata(guide);

export default function ReadingAReceiverSaleNoticePage() {
  return <GuideArticle guide={guide} cover={cover} />;
}

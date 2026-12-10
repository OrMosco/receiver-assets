import cover from "@/assets/receiver-risks-guide.webp";
import { GuideArticle, guideMetadata } from "@/components/guide-article";
import { receiverRisksGuide as guide } from "@/lib/receiver-notice-guide";

export const metadata = guideMetadata(guide);

export default function BeforeBiddingOnAReceiverSalePage() {
  return <GuideArticle guide={guide} cover={cover} />;
}

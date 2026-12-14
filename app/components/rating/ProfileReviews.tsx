// NGG_RATING_V2 — 프로필 요약 아래 "한줄 평가" 박스 (별점과 별개, 작성자 공개)
import Link from "next/link";

import { frameImage } from "@/app/lib/naegun-shop-products";
import type { ProfileReview } from "@/app/lib/user-rating";

import ReviewForm from "./ReviewForm";
import ReviewDeleteButton from "./ReviewDeleteButton";

import "./rating.css";

type Props = {
  gameName: string;
  tagLine: string;
  reviews: ProfileReview[];
  canDelete?: boolean;
};

const iconUrl = (id: number | null) =>
  `https://ddragon.leagueoflegends.com/cdn/16.19.1/img/profileicon/${id ?? 29}.png`;

export default function ProfileReviews({ gameName, tagLine, reviews, canDelete }: Props) {
  return (
    <section className="profile-result-summary ngg-review-box">
      <div className="profile-result-summary-title">
        <span>한줄 평가</span>

        {reviews.length > 0 && <small className="ngg-review-count">{reviews.length}개</small>}
      </div>

      <ReviewForm gameName={gameName} tagLine={tagLine} />

      {reviews.length > 0 ? (
        <ul className="ngg-review-list">
          {reviews.map((review) => (
            <li key={review.id}>
              <Link
                className="ngg-review-author"
                href={`/profile-search/result?gameName=${encodeURIComponent(
                  review.authorGameName,
                )}&tagLine=${encodeURIComponent(review.authorTagLine)}`}
              >
                <span className="ngg-review-avatar">
                  <img src={iconUrl(review.authorIconId)} alt="" loading="lazy" />
                  {frameImage(review.authorFrameSku) && (
                    <img
                      src={frameImage(review.authorFrameSku)!}
                      className="ng-shop-frame-deco"
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                    />
                  )}
                </span>
                <b>
                  {review.authorGameName}
                  <span>#{review.authorTagLine}</span>
                </b>
              </Link>
              <p>{review.comment}</p>
              <span className="ngg-review-date">{review.date}</span>
              {canDelete && <ReviewDeleteButton id={review.id} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ngg-review-empty">
          아직 등록된 한줄평이 없습니다.
          <br />
          내전을 같이 한 회원이라면 위 입력창에 첫 한줄평을 남겨보세요.
        </p>
      )}
    </section>
  );
}

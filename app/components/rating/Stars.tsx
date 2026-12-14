// NGG_RATING_V2 — 별 5개 표시 (평균값만큼 채워짐)
type Props = {
  value: number;
  className?: string;
};

export default function Stars({ value, className }: Props) {
  const safe = Number.isFinite(value) ? Math.max(0, Math.min(5, value)) : 0;

  return (
    <span
      className={`ngg-stars${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={`별점 5점 만점에 ${safe.toFixed(1)}점`}
    >
      <span className="ngg-stars-base" aria-hidden="true">★★★★★</span>
      <span
        className="ngg-stars-fill"
        aria-hidden="true"
        style={{ width: `${(safe / 5) * 100}%` }}
      >
        ★★★★★
      </span>
    </span>
  );
}

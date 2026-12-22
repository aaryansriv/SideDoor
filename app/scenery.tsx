export default function Scenery() {
  return (
    <svg
      aria-hidden="true"
      className="scenery"
      viewBox="0 0 620 210"
      preserveAspectRatio="xMaxYMax slice"
    >
      <defs>
        <linearGradient id="fade">
          <stop stopColor="#e4f4ee" />
          <stop offset="1" stopColor="#e4f4ee" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#c1e8e3" />
          <stop offset="1" stopColor="#f9f3cf" />
        </linearGradient>
        <path id="pine" d="M0 0l-4 15h2l-5 10h3l-6 12h20L4 25h3L2 15h2Z" />
      </defs>
      <path fill="url(#sky)" d="M0 0h620v210H0z" />
      <circle cx="492" cy="99" r="51" fill="#ffe7a4" />
      <g fill="#fff" opacity=".69">
        <path d="M150 83q14-10 29-9q18-31 45-4q18-4 32 13M465 53q12-9 26-8q20-28 45-4q28-5 39 12M306 125q21-17 39-11q13-12 30 11" />
      </g>
      <path
        fill="#addbd0"
        d="M0 179L164 126L204 141L291 106L333 119L354 118L387 126L450 101L507 117L620 71V210H0"
      />
      <path
        fill="#80c3b7"
        d="M0 175L153 151L220 159L281 144L370 161L435 131L486 121L529 102L559 106L620 80V210H0"
      />
      <path
        fill="#54a79b"
        d="M0 192Q128 170 185 156T275 156T414 178L620 113V210H0"
      />
      <path fill="#2b887f" d="M180 210Q327 193 410 162T520 143T620 117V210" />
      <path fill="#106359" d="M333 210Q416 178 499 172T620 138V210" />
      <g fill="#106359">
        {Array.from({ length: 43 }, (_, i) => (
          <use
            key={i}
            href="#pine"
            transform={
              "translate(" +
              (420 + 5 * i) +
              " " +
              (188 - i * 0.83) +
              ") scale(" +
              (0.22 + ((i * 13) % 9) * 0.003 * i) +
              ") translate(0 -36)"
            }
          />
        ))}
      </g>
      <path fill="#074b47" d="M440 210Q540 185 620 163V210" />
      <g fill="#074b47">
        {Array.from({ length: 15 }, (_, i) => (
          <use
            key={i}
            href="#pine"
            transform={
              "translate(" +
              (500 + 9 * i) +
              " " +
              (204 - i * 2.2) +
              ") scale(" +
              (0.5 + ((i * 5) % 7) * 0.022 * i) +
              ") translate(0 -36)"
            }
          />
        ))}
      </g>
      <path
        d="M105 158C230 178 357 57 295 54S280 166 416 64"
        fill="none"
        stroke="#207069"
        strokeDasharray="6 6"
        strokeWidth="2"
      />
      <g transform="translate(385 34) rotate(-7)">
        <path d="M0 21L93 0L42 62L31 36Z" fill="#fff" />
        <path d="M31 36L93 0L24 28L14 52Z" fill="#67afa5" />
        <path d="M31 36L14 52L35 43Z" fill="#1b7168" />
      </g>
      <path fill="url(#fade)" d="M0 0h255v210H0z" />
    </svg>
  );
}

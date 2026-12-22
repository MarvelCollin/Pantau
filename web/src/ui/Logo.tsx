export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg viewBox="0 0 256 256" width={size} height={size} aria-hidden="true">
      <g transform="translate(0 -4.14)">
        <path
          fill="var(--brand-lid)"
          fillRule="evenodd"
          d="M16.7 150.7L116.7 50.7A16 16 0 0 1 139.3 50.7L239.3 150.7A16 16 0 0 1 237 175.2Q128 249.3 19 175.2A16 16 0 0 1 16.7 150.7ZM128 84.6L203 159.6Q128 210.7 53 159.6Z"
        />
        <path fill="var(--brand-pupil)" d="M98 147a30 30 0 1 0 60 0a30 30 0 1 0 -60 0Z" />
      </g>
    </svg>
  )
}

import { rem } from "@mantine/core";

interface Props {
  size?: number | string;
}

// The logo Forgejo serves at /assets/img/logo.svg, with its own colors.
export function ForgejoIcon({ size }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 212 212"
      style={{ width: rem(size), height: rem(size) }}
      fill="none"
    >
      <g transform="translate(6 6)">
        <path
          d="M58 168V70a50 50 0 0 1 50-50h20"
          stroke="#f60"
          strokeWidth={25}
        />
        <path
          d="M58 168v-30a50 50 0 0 1 50-50h20"
          stroke="#d40000"
          strokeWidth={25}
        />
        <circle cx="142" cy="20" r="18" stroke="#f60" strokeWidth={15} />
        <circle cx="142" cy="88" r="18" stroke="#d40000" strokeWidth={15} />
        <circle cx="58" cy="180" r="18" stroke="#d40000" strokeWidth={15} />
      </g>
    </svg>
  );
}

export function AbilityRadar() {
  return (
    <svg viewBox="0 0 210 156" aria-hidden="true">
      <g fill="none" stroke="var(--radar-line, #97b2e9)" strokeWidth=".8">
        {[1, 0.78, 0.56, 0.34].map((v) => (
          <polygon
            key={v}
            transform={"translate(105 80) scale(" + v + ")"}
            points="0,-76 73,-23 45,62 -45,62 -73,-23"
          />
        ))}
        <path d="M105 4V80L178 57M150 142L105 80L60 142M32 57L105 80" />
      </g>
      <polygon
        points="105,22 166,61 128,112 64,136 62,66"
        fill="var(--blue)"
        fillOpacity=".165"
        stroke="var(--blue)"
        strokeWidth="2"
      />
      {[
        [105, 22],
        [166, 61],
        [128, 112],
        [64, 136],
        [62, 66],
      ].map(([x, y]) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r="4"
          fill="var(--paper)"
          stroke="var(--blue)"
          strokeWidth="2"
        />
      ))}
    </svg>
  );
}

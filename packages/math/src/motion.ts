const still = matchMedia('(prefers-reduced-motion: reduce)')
export const motionOn = (): boolean => !still.matches

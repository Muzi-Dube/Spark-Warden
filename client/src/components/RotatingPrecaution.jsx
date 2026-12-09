import { useEffect, useState } from 'react'
import bulbIcon from '../assets/bulb-svgrepo-com.svg'
import { SAFETY_PRECAUTIONS } from '../data/safetyPrecautions'

export default function RotatingPrecaution() {
  const [index, setIndex] = useState(0)
  const [isPaused, setIsPaused] = useState(false)

  useEffect(() => {
    if (isPaused || SAFETY_PRECAUTIONS.length <= 1) return undefined
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % SAFETY_PRECAUTIONS.length)
    }, 5500)
    return () => window.clearInterval(timer)
  }, [isPaused])

  const precaution = SAFETY_PRECAUTIONS[index]

  return (
    <div
      className="precaution-ticker"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      aria-live="off"
    >
      <span className="precaution-label" aria-hidden="true">
        <img src={bulbIcon} alt="" className="precaution-bulb-img" />
        <span>Safety tip</span>
      </span>
      <p key={index} className="precaution-text">
        {precaution}
      </p>
    </div>
  )
}

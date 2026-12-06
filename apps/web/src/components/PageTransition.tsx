import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import * as React from 'react'

type TransitionType = 'fade' | 'slide-up' | 'slide-down' | 'scale' | 'flip'

interface PageTransitionProps {
  type?: TransitionType
  duration?: number
  children?: React.ReactNode
}

export function PageTransition({ type = 'slide-up', duration = 320 }: PageTransitionProps) {
  const location = useLocation()
  const [isMounted, setIsMounted] = useState(true)
  const [isExiting, setIsExiting] = useState(false)

  // Force remount when route changes
  const routeKey = location.pathname + location.search

  useEffect(() => {
    setIsMounted(false)
    setIsExiting(false)
    // Small delay to allow exit animation
    const timer = setTimeout(() => {
      setIsMounted(true)
    }, isExiting ? duration : 0)
    return () => clearTimeout(timer)
  }, [routeKey, duration, isExiting])

  if (!isMounted) {
    return <Outlet key={routeKey} />
  }

  return (
    <div
      key={routeKey}
      className={`page-transition page-transition--${type}`}
      style={{ animationDuration: `${duration}ms` } as React.CSSProperties}
      role="region"
      aria-label="Page content"
    >
      <Outlet />
    </div>
  )
}

// Staggered entrance for child elements
export function StaggeredEntrance({
  children,
  delay = 80,
  className = '',
}: {
  children: React.ReactNode
  delay?: number
  className?: string
}) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 0)
    return () => clearTimeout(timer)
  }, [])

  const childArray = React.Children.toArray(children)
  return (
    <div className={`staggered-entrance ${className}`}>
      {childArray.map((child, index) =>
        React.isValidElement(child) ? (
          React.cloneElement(child as React.ReactElement<any>, {
            style: {
              ...((child.props as any).style || {}),
              animationDelay: `${index * delay}ms`,
            } as React.CSSProperties,
            className: `${(child.props as any).className || ''} staggered-item${visible ? ' visible' : ''}`,
          })
        ) : child
      )}
    </div>
  )
}
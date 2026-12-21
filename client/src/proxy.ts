import { clerkClient, clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'

const isPublicRoute = createRouteMatcher(['/sign-in(.*)', '/sign-up(.*)', '/api/webhooks(.*)'])
const isOnboardingRoute = createRouteMatcher(['/onboarding(.*)'])

export default clerkMiddleware(async (auth, request) => {
  const { userId } = await auth()
  if (!userId) {
    if (isPublicRoute(request) || request.nextUrl.pathname === '/') return
    await auth.protect()
    return
  }
  if (isPublicRoute(request) || isOnboardingRoute(request)) return undefined

  const clerk = await clerkClient()
  const user = await clerk.users.getUser(userId)
  if (user.publicMetadata.role !== 'admin' && user.publicMetadata.profile_complete !== true) {
    return NextResponse.redirect(new URL('/onboarding', request.url))
  }
})

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|mp4|webm|ogg|mp3|wav|m4a)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
}

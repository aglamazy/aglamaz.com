/**
 * Centralized URL generation utility
 *
 * Provides consistent URL generation across the application,
 * especially for emails and external links.
 */

import { AppRoute, ApiRoute, type UrlParams } from '@/shared/entities/Routes';

// Re-export for convenience
export { AppRoute, ApiRoute, type UrlParams };

/**
 * Route definitions with their path templates
 */
export const routePaths: Record<AppRoute, string> = {
  // Public pages
  [AppRoute.HOME]: '/{locale}',
  [AppRoute.CONTACT]: '/{locale}/contact',
  [AppRoute.TERMS]: '/{locale}/terms',
  [AppRoute.PRIVACY]: '/{locale}/privacy',
  [AppRoute.BLOG]: '/{locale}/blog',
  [AppRoute.BLOG_POST]: '/{locale}/blog/{id}',

  // Auth pages
  [AppRoute.AUTH_SIGNUP]: '/auth/signup',
  [AppRoute.AUTH_SIGNUP_VERIFY]: '/auth/signup/verify',
  [AppRoute.AUTH_INVITE]: '/auth/invite/{token}',
  [AppRoute.AUTH_INVITE_VERIFY]: '/auth/invite/{token}/verify',
  [AppRoute.AUTH_WELCOME_CREDENTIALS]: '/auth/welcome/credentials',
  [AppRoute.AUTH_PASSWORD_RESET]: '/auth/password/reset',

  // App pages (member area)
  [AppRoute.APP_DASHBOARD]: '/app',
  [AppRoute.APP_CALENDAR]: '/app/calendar',
  [AppRoute.APP_BLOG]: '/app/blog',
  [AppRoute.APP_SETTINGS]: '/app/settings',
  [AppRoute.APP_ANNIVERSARY_EVENT]: '/app/anniversaries/{id}/events/{eventId}',
  [AppRoute.APP_ANNIVERSARY_EVENT_NEW]: '/app/anniversaries/{id}/events/new',
  [AppRoute.APP_SLIDESHOW]: '/app/slideshow',
  [AppRoute.APP_PHOTOS]: '/app/photos',
  [AppRoute.APP_MANAGE_PREFERENCES]: '/app/manage-preferences',

  // Admin pages
  [AppRoute.ADMIN_DASHBOARD]: '/admin/dashboard',
  [AppRoute.ADMIN_SITE_MEMBERS]: '/admin/site-members',
  [AppRoute.ADMIN_PENDING_MEMBERS]: '/admin/pending-members',
  [AppRoute.ADMIN_ANNIVERSARIES]: '/admin/anniversaries',
  [AppRoute.ADMIN_LOGIN_AUDIT]: '/admin/login-audit',
};


/**
 * Get a relative path (without base URL) for a route
 *
 * @example
 * getPath(AppRoute.ADMIN_SITE_MEMBERS)
 * // => "/admin/site-members"
 */
export function getPath(
  route: AppRoute,
  params?: UrlParams,
  queryParams?: Record<string, string | undefined>
): string {
  let path = routePaths[route];

  // Substitute path parameters
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined) {
        path = path.replace(`{${key}}`, value);
      }
    });
  }

  // Check for unsubstituted parameters
  const unsubstituted = path.match(/\{([^}]+)\}/);
  if (unsubstituted) {
    throw new Error(
      `Missing required parameter "${unsubstituted[1]}" for route ${route}. ` +
      `Path template: "${routePaths[route]}"`
    );
  }

  // Add query parameters
  if (queryParams && Object.keys(queryParams).length > 0) {
    const searchParams = new URLSearchParams();
    Object.entries(queryParams).forEach(([key, value]) => {
      if (value !== undefined) {
        searchParams.append(key, value);
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      path += `?${queryString}`;
    }
  }

  return path;
}

/**
 * API route path templates
 * Routes with {id}, {photoId}, {pageId}, {userId}, {memberId} etc. should be passed via pathParams
 */
export const apiRoutePaths: Record<ApiRoute, string> = {
  // Auth routes (non-site-scoped)
  [ApiRoute.AUTH_ME]: '/api/auth/me',
  [ApiRoute.AUTH_LOGOUT]: '/api/auth/logout',
  [ApiRoute.AUTH_REFRESH_LOGOUT]: '/api/auth/refresh/logout',
  [ApiRoute.AUTH_REFRESH]: '/api/auth/refresh',
  [ApiRoute.AUTH_LOGIN]: '/api/auth/login',
  [ApiRoute.AUTH_SIGNUP_REQUEST_VERIFICATION]: '/api/signup/request-verification',
  [ApiRoute.AUTH_SIGNUP_COMPLETE_VERIFICATION]: '/api/signup/complete-verification',
  [ApiRoute.AUTH_SIGNUP_VERIFY]: '/api/signup/verify',
  [ApiRoute.AUTH_ME_FIREBASE_TOKEN]: '/api/auth/me/firebase-token',
  [ApiRoute.AUTH_INVITE_ME]: '/api/auth/me',
  [ApiRoute.AUTH_INVITE_BY_TOKEN]: '/api/invite/{token}',

  // Non-site scoped
  [ApiRoute.SITE_PUBLIC_INFO]: '/api/site',
  [ApiRoute.ADMIN_CONTACT_MESSAGES]: '/api/admin/contact',
  [ApiRoute.ADMIN_CONTACT_MESSAGES_COUNT]: '/api/admin/contact/count',
  [ApiRoute.USER_BLOG_ENABLE]: '/api/user/{userId}/blog/enable',
  [ApiRoute.USER_BLOG_REGISTER]: '/api/user/{userId}/blog/register',

  // Site info
  [ApiRoute.SITE_INFO]: '/api/site/{siteId}',
  [ApiRoute.SITE_DESCRIPTION]: '/api/site/{siteId}/description',
  [ApiRoute.SITE_SETTINGS]: '/api/site/{siteId}/settings',

  // Pictures & Photos
  [ApiRoute.SITE_CONTENT_IMAGES]: '/api/site/{siteId}/content-images',
  [ApiRoute.SITE_PICTURES]: '/api/site/{siteId}/pictures',
  [ApiRoute.SITE_PHOTOS]: '/api/site/{siteId}/photos',
  [ApiRoute.SITE_PHOTO_BY_ID]: '/api/site/{siteId}/photos/{photoId}',
  [ApiRoute.SITE_PHOTO_IMAGE_LIKES]: '/api/site/{siteId}/photos/{photoId}/image-likes',
  [ApiRoute.SITE_PICTURES_LIKES]: '/api/site/{siteId}/pictures/likes',

  // Anniversaries & Calendar
  [ApiRoute.SITE_ANNIVERSARIES]: '/api/site/{siteId}/anniversaries',
  [ApiRoute.SITE_ANNIVERSARIES_SEARCH]: '/api/site/{siteId}/anniversaries/search',
  [ApiRoute.SITE_ANNIVERSARY_BY_ID]: '/api/site/{siteId}/anniversaries/{anniversaryId}',
  [ApiRoute.SITE_ANNIVERSARY_PHOTO]: '/api/site/{siteId}/anniversaries/{anniversaryId}/photo',
  [ApiRoute.SITE_ANNIVERSARY_EVENT_BY_ID]: '/api/site/{siteId}/anniversaries/{anniversaryId}/events/{eventId}',
  [ApiRoute.SITE_ANNIVERSARY_EVENT_IMAGE_LIKES]: '/api/site/{siteId}/anniversaries/{anniversaryId}/events/{eventId}/image-likes',
  [ApiRoute.SITE_ANNIVERSARY_EVENTS]: '/api/site/{siteId}/anniversaries/{anniversaryId}/events',
  [ApiRoute.SITE_ANNIVERSARY_BLESSING_PAGES]: '/api/site/{siteId}/anniversaries/{anniversaryId}/blessing-pages',
  [ApiRoute.SITE_CALENDAR_OCCURRENCES]: '/api/site/{siteId}/calendar/occurrences',

  // Members
  [ApiRoute.SITE_MEMBER_INFO]: '/api/site/{siteId}/member-info',
  [ApiRoute.SITE_MEMBERS]: '/api/site/{siteId}/members',
  [ApiRoute.SITE_MEMBERS_PUBLIC]: '/api/site/{siteId}/members/public',
  [ApiRoute.SITE_MEMBERS_COUNT]: '/api/site/{siteId}/members/count',
  [ApiRoute.SITE_MEMBER_BY_ID]: '/api/site/{siteId}/members/{memberId}',
  [ApiRoute.SITE_MEMBERS_APPROVE]: '/api/site/{siteId}/members/approve',
  [ApiRoute.SITE_MEMBERS_REJECT]: '/api/site/{siteId}/members/reject',
  [ApiRoute.SITE_PENDING_MEMBERS]: '/api/site/{siteId}/pending-members',
  [ApiRoute.SITE_PENDING_MEMBERS_COUNT]: '/api/site/{siteId}/pending-members/count',
  [ApiRoute.SITE_PENDING_MEMBERS_APPROVE]: '/api/site/{siteId}/pending-members/approve',
  [ApiRoute.SITE_PENDING_MEMBERS_REJECT]: '/api/site/{siteId}/pending-members/reject',
  [ApiRoute.SITE_INVITES]: '/api/site/{siteId}/invites',

  // Profile
  [ApiRoute.SITE_PROFILE]: '/api/site/{siteId}/profile',
  [ApiRoute.SITE_PROFILE_AVATAR]: '/api/site/{siteId}/profile/avatar',
  [ApiRoute.SITE_NOTIFICATION_PREFERENCES]: '/api/site/{siteId}/notification-preferences',

  // Blog
  [ApiRoute.SITE_BLOG]: '/api/site/{siteId}/blog',
  [ApiRoute.SITE_BLOG_COUNT]: '/api/site/{siteId}/blog/count',
  [ApiRoute.SITE_BLOG_ENABLE]: '/api/site/{siteId}/blog/enable',
  [ApiRoute.SITE_BLOG_SLUG_CHECK]: '/api/site/{siteId}/blog/check-handle',
  [ApiRoute.SITE_BLOG_TRANSLATE]: '/api/site/{siteId}/blog/translate',
  [ApiRoute.SITE_BLOG_LIKE]: '/api/site/{siteId}/blog/{postId}/like',
  [ApiRoute.SITE_BLOG_SHARE]: '/api/site/{siteId}/blog/{postId}/share',
  [ApiRoute.SITE_BLOG_REQUEST_REVIEW]: '/api/site/{siteId}/blog/{postId}/request-review',

  // Blessing Pages
  [ApiRoute.SITE_BLESSING_PAGES_BY_SLUG]: '/api/site/{siteId}/blessing-pages/by-slug/{slug}',
  [ApiRoute.SITE_BLESSING_PAGE_BY_ID]: '/api/site/{siteId}/blessing-pages/{pageId}',
  [ApiRoute.SITE_BLESSING_PAGE_BLESSINGS]: '/api/site/{siteId}/blessing-pages/{pageId}/blessings',
  [ApiRoute.SITE_BLESSING_BY_ID]: '/api/site/{siteId}/blessing-pages/{pageId}/blessings/{blessingId}',
  [ApiRoute.SITE_BLESSING_PAGE_PUBLIC_BLESSINGS]: '/api/site/{siteId}/blessing-pages/{pageId}/blessings/public',

  // Admin
  [ApiRoute.SITE_ADMIN_CONTACT]: '/api/site/{siteId}/admin/contact',
  [ApiRoute.SITE_ADMIN_CACHE_REVALIDATE]: '/api/site/{siteId}/admin/cache/revalidate',
  [ApiRoute.SITE_ADMIN_USER_HARD_DELETE]: '/api/site/{siteId}/admin/users/{userId}/hard-delete',
  [ApiRoute.SITE_ADMIN_OWNER]: '/api/site/{siteId}/admin/owner',
  [ApiRoute.SITE_LOGIN_AUDIT]: '/api/site/{siteId}/login-audit',
  [ApiRoute.SITE_EMAIL_TRACKING_SUMMARY]: '/api/site/{siteId}/email-tracking-summary',
  [ApiRoute.SITE_EMAIL_TRACKING_DETAIL]: '/api/site/{siteId}/email-tracking-summary/detail',
  [ApiRoute.SITE_DIGEST_PREVIEW_SEND]: '/api/site/{siteId}/digest-preview-send',
  [ApiRoute.SITE_DIGEST_PUBLISH_NOW]: '/api/site/{siteId}/digest-publish-now',
  [ApiRoute.SITE_SEND_SETTINGS]: '/api/site/{siteId}/send-settings',

  // Dropbox
  [ApiRoute.SITE_DROPBOX_BROWSE]: '/api/site/{siteId}/dropbox/browse',
  [ApiRoute.SITE_DROPBOX_IMPORT]: '/api/site/{siteId}/dropbox/import',

  // Contact
  [ApiRoute.SITE_CONTACT]: '/api/site/{siteId}/contact',

  // Growth (public marketing-page email capture, distinct from Member data)
  [ApiRoute.SITE_GROWTH_SIGNUP]: '/api/site/{siteId}/growth-signup',

  // Blog subscribe (public post-notify email capture; admin-visible list)
  [ApiRoute.SITE_BLOG_SUBSCRIBE]: '/api/site/{siteId}/blog-subscribe',
  [ApiRoute.SITE_BLOG_SUBSCRIBERS]: '/api/site/{siteId}/blog-subscribers',

  // Token-gated reminder preferences
  [ApiRoute.REMINDER_PREFERENCES]: '/api/notifications/preferences',

  // Review (token-gated, non-site-scoped)
  [ApiRoute.REVIEW_DECISION]: '/api/review/{token}',

  // Email open/click tracking (token-gated, non-site-scoped)
  [ApiRoute.TRACK_PIXEL]: '/api/track/pixel/{token}',
  [ApiRoute.TRACK_CLICK]: '/api/track/click/{token}',
};

/**
 * Get an API path with siteId and path params substituted
 *
 * @example
 * getApiPath(ApiRoute.SITE_PICTURES, 'abc123')
 * // => "/api/site/abc123/pictures"
 *
 * @example
 * getApiPath(ApiRoute.SITE_PHOTO_BY_ID, 'abc123', { photoId: 'photo_123' })
 * // => "/api/site/abc123/photos/photo_123"
 *
 * @example
 * getApiPath(ApiRoute.SITE_ANNIVERSARIES, 'abc123', {}, { month: '5', year: '2024' })
 * // => "/api/site/abc123/anniversaries?month=5&year=2024"
 */
export function getApiPath(
  route: ApiRoute,
  siteId: string,
  pathParams?: Record<string, string | undefined>,
  queryParams?: Record<string, string | undefined>
): string {
  let path = apiRoutePaths[route];

  // Substitute siteId
  path = path.replace('{siteId}', siteId);

  // Substitute path parameters (photoId, memberId, etc.)
  if (pathParams) {
    Object.entries(pathParams).forEach(([key, value]) => {
      if (value !== undefined) {
        path = path.replace(`{${key}}`, value);
      }
    });
  }

  // Check for unsubstituted parameters
  const unsubstituted = path.match(/\{([^}]+)\}/);
  if (unsubstituted) {
    throw new Error(
      `Missing required path parameter "${unsubstituted[1]}" for route ${route}. ` +
      `Path template: "${apiRoutePaths[route]}"`
    );
  }

  // Add query parameters
  if (queryParams && Object.keys(queryParams).length > 0) {
    const searchParams = new URLSearchParams();
    Object.entries(queryParams).forEach(([key, value]) => {
      if (value !== undefined) {
        searchParams.append(key, value);
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      path += `?${queryString}`;
    }
  }

  return path;
}

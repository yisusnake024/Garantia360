import { Router } from 'express';
import {
  onboardingSchema,
  updateProfileSchema,
} from '../../../shared/schemas/auth.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  verifyFirebaseTokenOnly,
} from '../../middlewares/authenticate.ts';
import { asyncHandler } from '../../middlewares/error-handler.ts';
import { authRateLimiter } from '../../middlewares/rate-limit.ts';
import { validateRequest } from '../../middlewares/validate.ts';
import {
  checkCanClaimInitialAdmin,
  claimInitialAdminProfile,
  completeUserOnboarding,
  getUserProfileByUid,
  listUserRecentAuditEvents,
  updateAuthenticatedProfile,
} from './auth.service.ts';

export const authRouter = Router();

function getAuditMeta(req: AuthenticatedRequest) {
  return {
    ipAddress: req.ip || undefined,
    userAgent: req.get('user-agent') || undefined,
  };
}

authRouter.get(
  '/session',
  verifyFirebaseTokenOnly,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const uid = req.auth!.uid;
    const email = req.auth!.email;
    const profile = await getUserProfileByUid(uid);
    const canClaimInitialAdmin = profile
      ? false
      : await checkCanClaimInitialAdmin(email);

    res.json({
      authenticated: true,
      uid,
      email,
      displayName: req.auth!.fullName,
      needsOnboarding: !profile,
      canClaimInitialAdmin,
      profile,
    });
  })
);

authRouter.post(
  '/onboarding',
  authRateLimiter,
  verifyFirebaseTokenOnly,
  validateRequest({ body: onboardingSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const profile = await completeUserOnboarding({
      uid: req.auth!.uid,
      email: req.auth!.email,
      input: req.body,
      meta: getAuditMeta(req),
    });

    res.status(201).json({ profile });
  })
);

authRouter.post(
  '/claim-admin',
  authRateLimiter,
  verifyFirebaseTokenOnly,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const profile = await claimInitialAdminProfile({
      uid: req.auth!.uid,
      email: req.auth!.email,
      fullName: req.auth!.fullName,
      meta: getAuditMeta(req),
    });

    res.status(201).json({ profile });
  })
);

authRouter.patch(
  '/profile',
  requireAuth,
  validateRequest({ body: updateProfileSchema }),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const profile = await updateAuthenticatedProfile({
      userId: req.auth!.userId,
      uid: req.auth!.uid,
      companyId: req.auth!.companyId,
      input: req.body,
      meta: getAuditMeta(req),
    });

    res.json({ profile });
  })
);

authRouter.get(
  '/audit-recent',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const items = await listUserRecentAuditEvents(req.auth!.userId);
    res.json({ items });
  })
);

// api/_handlers/organizations/manage.js
// GET & POST /api/organizations/manage — Multi-Organisation Workspace Switcher & Management

import { v4 as uuidv4 } from "uuid";
import { getAuthenticatedUser, signJwt, auditLog, JWT_EXPIRY_SECONDS } from "../../_lib/auth.js";
import { redis, KEYS } from "../../_lib/redis.js";
import { setCorsHeaders, handleOptions, successResponse, errorResponse } from "../../_lib/cors.js";

const USER_ORGS_KEY = (userId) => `govenics:user:orgs:${userId}`;
const ORG_MEMBERS_KEY = (companyId) => `govenics:org:members:${companyId}`;

export async function getUserOrganizations(user) {
  if (!user?.userId) return [];
  const orgIds = (await redis.smembers(USER_ORGS_KEY(user.userId))) || [];
  const idSet = new Set(orgIds);
  if (user.companyId) idSet.add(user.companyId);

  const list = [];
  for (const cid of idSet) {
    const raw = await redis.get(KEYS.company(cid));
    if (!raw) continue;
    const comp = typeof raw === "string" ? JSON.parse(raw) : raw;
    const membersRaw = await redis.get(ORG_MEMBERS_KEY(cid));
    const members = membersRaw ? (typeof membersRaw === "string" ? JSON.parse(membersRaw) : membersRaw) : [];
    const me = members.find((m) => m.userId === user.userId || m.email === user.email);
    list.push({
      ...comp,
      role: me?.role || (comp.ownerId === user.userId ? "Organization Administrator" : "Member"),
      isActiveWorkspace: cid === user.companyId,
    });
  }
  return list;
}

export default async function handler(req, res) {
  setCorsHeaders(res, req.headers?.origin);
  if (handleOptions(req, res)) return;

  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return errorResponse(res, 401, "Not authenticated.");

    if (req.method === "GET") {
      const organizations = await getUserOrganizations(user);
      const activeOrgId = user.companyId || organizations[0]?.companyId || null;
      const membersRaw = activeOrgId ? await redis.get(ORG_MEMBERS_KEY(activeOrgId)) : null;
      const members = membersRaw
        ? typeof membersRaw === "string"
          ? JSON.parse(membersRaw)
          : membersRaw
        : [
            {
              userId: user.userId,
              fullName: user.fullName,
              email: user.email,
              role: "Organization Administrator",
              status: "Active",
            },
          ];

      return successResponse(res, {
        activeCompanyId: activeOrgId,
        organizations,
        members,
      });
    }

    if (req.method === "POST") {
      const { action, companyId, organization, member } = req.body || {};

      if (action === "switch") {
        if (!companyId) return errorResponse(res, 400, "companyId is required.");
        const orgs = await getUserOrganizations(user);
        const target = orgs.find((o) => o.companyId === companyId);
        if (!target) return errorResponse(res, 403, "You do not have access to this organisation.");

        const userRaw = await redis.get(KEYS.user(user.userId));
        if (userRaw) {
          const stored = typeof userRaw === "string" ? JSON.parse(userRaw) : userRaw;
          stored.companyId = companyId;
          await redis.set(KEYS.user(user.userId), JSON.stringify(stored));
        }

        const token = signJwt(
          {
            sub: user.userId,
            userId: user.userId,
            preferredUserId: user.preferredUserId || user.userId,
            email: user.email,
            fullName: user.fullName,
            companyId,
            companyName: target.companyName,
            industrySector: target.industrySector || "",
            accountStatus: "active",
          },
          { expiresIn: JWT_EXPIRY_SECONDS }
        );

        const isProd = process.env.NODE_ENV === "production";
        const secureFlag = isProd ? "; Secure" : "";
        res.setHeader("Set-Cookie", [
          `govenics_jwt=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${JWT_EXPIRY_SECONDS}${secureFlag}`,
        ]);

        await auditLog(user.userId, "ORGANISATION_SWITCHED", { companyId, companyName: target.companyName });
        return successResponse(res, {
          activeCompanyId: companyId,
          company: target,
          token,
          message: `Switched workspace to ${target.companyName}.`,
        });
      }

      if (action === "add") {
        if (!organization?.companyName?.trim()) {
          return errorResponse(res, 400, "Organisation / Company Name is required.");
        }
        const newOrgId = uuidv4();
        const now = new Date().toISOString();
        const record = {
          companyId: newOrgId,
          ownerId: user.userId,
          companyName: organization.companyName.trim(),
          businessRegistrationType: organization.entityType || "",
          cinOrLlpin: organization.cinOrLlpin || "",
          registeredAddress: organization.registeredAddress || "",
          country: organization.country || "India",
          state: organization.state || "",
          city: organization.city || "",
          industrySector: organization.primaryIndustry || "",
          secondaryIndustries: Array.isArray(organization.secondaryIndustries)
            ? organization.secondaryIndustries
            : [],
          businessOperations: Array.isArray(organization.businessActivities)
            ? organization.businessActivities
            : typeof organization.businessActivities === "string"
            ? organization.businessActivities.split(",").map((s) => s.trim()).filter(Boolean)
            : [],
          mcaClassification: organization.mcaClassification || "",
          nicCode: organization.nicCode || "",
          employeeCount: organization.employeeCount ? Number(organization.employeeCount) : null,
          turnoverRange: organization.turnoverRange || "",
          establishmentsCount: Number(organization.establishmentsCount) || 1,
          gstDetails: organization.gstDetails || "",
          createdAt: now,
          updatedAt: now,
        };

        await redis.set(KEYS.company(newOrgId), JSON.stringify(record));
        await redis.sadd(USER_ORGS_KEY(user.userId), newOrgId);
        await redis.set(
          ORG_MEMBERS_KEY(newOrgId),
          JSON.stringify([
            {
              userId: user.userId,
              fullName: user.fullName,
              email: user.email,
              role: "Organization Administrator",
              status: "Active",
              joinedAt: now,
            },
          ])
        );

        await auditLog(user.userId, "ADDITIONAL_ORGANISATION_ADDED", {
          companyId: newOrgId,
          companyName: record.companyName,
        });

        const organizations = await getUserOrganizations(user);
        return successResponse(res, {
          organization: record,
          organizations,
          message: `Organisation "${record.companyName}" added.`,
        });
      }

      if (action === "addMember") {
        const targetCid = companyId || user.companyId;
        if (!targetCid || !member?.email) {
          return errorResponse(res, 400, "companyId and member email are required.");
        }
        const raw = await redis.get(ORG_MEMBERS_KEY(targetCid));
        const list = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : [];
        const newMember = {
          userId: `invited-${Date.now()}`,
          fullName: member.fullName || member.email.split("@")[0],
          email: member.email.trim().toLowerCase(),
          role: member.role || "Compliance Officer",
          status: "Invited",
          joinedAt: new Date().toISOString(),
        };
        list.push(newMember);
        await redis.set(ORG_MEMBERS_KEY(targetCid), JSON.stringify(list));
        return successResponse(res, { members: list, message: "Member added." });
      }

      return errorResponse(res, 400, "Unknown action.");
    }

    return errorResponse(res, 405, "Method Not Allowed");
  } catch (err) {
    console.error("[organizations/manage] Error:", err);
    return errorResponse(res, 500, "Error managing organisations.");
  }
}

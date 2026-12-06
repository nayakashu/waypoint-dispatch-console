import { ShieldCheck } from "lucide-react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Avatar, Badge, Card } from "@/components/ui/display";
import { getDb } from "@/data/instance";
import { PERSONA_IDS } from "@/data/seed";
import { useDocumentTitle } from "@/hooks";
import { ROLE_LABEL } from "@/lib/permissions";
import { ROLES, type Role } from "@/types/domain";
import { useSession } from "@/stores/session";

const ROLE_SUMMARY: Record<Role, string> = {
  admin: "Full access including organization settings, approvals and audit log.",
  dispatcher: "Runs the day: shipments, dispatch, exceptions and the manifest.",
  planner: "Builds routes and rate cards for upcoming days.",
  viewer: "Read only access to shipments, routes, fleet and rates.",
};

/** Mock sign in: pick a persona. There is no password in this demo. */
export function LoginPage() {
  useDocumentTitle("Sign in");
  const user = useSession((s) => s.user);
  const login = useSession((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  if (user) return <Navigate to={from} replace />;

  const personas = ROLES.map((role) => ({ role, person: getDb().people.get(PERSONA_IDS[role]) }));

  return (
    <div className="flex min-h-full items-center justify-center bg-background p-6">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary text-lg font-bold text-primary-foreground">
            W
          </span>
          <div>
            <h1 className="text-xl font-semibold">Sign in to Waypoint</h1>
            <p className="text-sm text-muted-foreground">
              Choose a demo persona to explore role based access.
            </p>
          </div>
        </div>
        <Card>
          <ul className="divide-y">
            {personas.map(({ role, person }) =>
              person ? (
                <li key={role}>
                  <button
                    type="button"
                    onClick={() => {
                      login(person.id);
                      navigate(from, { replace: true });
                    }}
                    className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-surface-muted"
                  >
                    <Avatar name={person.name} color={person.avatarColor} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-sm font-medium">
                        Continue as {person.name}
                        <Badge tone={role === "admin" ? "info" : "neutral"}>
                          {ROLE_LABEL[role]}
                        </Badge>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{ROLE_SUMMARY[role]}</p>
                    </div>
                  </button>
                </li>
              ) : null,
            )}
          </ul>
        </Card>
        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4" aria-hidden />
          Data is generated in memory and resets on reload.
        </p>
      </div>
    </div>
  );
}

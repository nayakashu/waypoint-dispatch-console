import { Link, isRouteErrorResponse, useRouteError } from "react-router";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/display";

export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : "Unknown error";
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <EmptyState
        title={notFound ? "Page not found" : "Something went wrong"}
        description={notFound ? "The page you are looking for does not exist." : message}
        action={
          <Link to="/" className={buttonVariants({ variant: "secondary" })}>
            Back to dashboard
          </Link>
        }
      />
    </div>
  );
}

export function NotFoundPage() {
  return (
    <EmptyState
      title="Page not found"
      description="The page you are looking for does not exist or was moved."
      action={
        <Link to="/" className={buttonVariants({ variant: "secondary" })}>
          Back to dashboard
        </Link>
      }
    />
  );
}

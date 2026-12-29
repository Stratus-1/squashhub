import { PageHeader } from "@/components/PageHeader";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useMemberFrame } from "@/lib/member-frame";
import { Link } from "react-router-dom";

const NotFound = () => {
  const { user } = useAuth();
  const memberPage = useMemberFrame() && !!user;
  if (memberPage) return (
    <div className="bottom-nav-safe">
      <SEO title="Page Not Found" noIndex />
      <PageHeader title="Page not found" subtitle="The link is old, or has a typing mistake" />
      <div className="px-4 pt-6"><Button asChild><Link to="/">Go to Home</Link></Button></div>
    </div>
  );
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted">
      <SEO title="Page Not Found" noIndex />
      <div className="text-center">
        <h1 className="mb-4 text-4xl font-bold">404</h1>
        <p className="mb-4 text-xl text-muted-foreground">Oops! Page not found</p>
        <a href="/" className="text-primary underline hover:text-primary/90">
          Return to Home
        </a>
      </div>
    </div>
  );
};

export default NotFound;

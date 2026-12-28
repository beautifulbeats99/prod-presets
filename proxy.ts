import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return response;
  }

  const cookiesToApply: Array<{
    name: string;
    value: string;
    options: CookieOptions;
  }> = [];

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (
        cookiesToSet: {
          name: string;
          value: string;
          options: CookieOptions;
        }[]
      ) => {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          cookiesToApply.push({ name, value, options });
        });
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search, searchParams } = request.nextUrl;

  const redirectWithCookies = (targetPath: string) => {
    const redirectResponse = NextResponse.redirect(
      new URL(`${targetPath}${search}`, request.url)
    );
    cookiesToApply.forEach(({ name, value, options }) => {
      redirectResponse.cookies.set(name, value, options);
    });
    return redirectResponse;
  };

  if (pathname === "/" && user) {
    return redirectWithCookies("/home");
  }

  if (pathname === "/home" && !user) {
    // Allow guest buyers returning from Stripe Checkout so client-side /api/checkout/claim
    // can exchange session_id for a session right on /home without bouncing to /.
    const isCheckoutClaimReturn =
      searchParams.get("checkout") === "success" &&
      Boolean(searchParams.get("session_id"));

    if (!isCheckoutClaimReturn) {
      return redirectWithCookies("/");
    }
  }

  return response;
}

export const config = {
  matcher: ["/", "/home"],
};

import { NextRequest, NextResponse } from "next/server";
import { publicArticleJson } from "@/app/lib/publicArticleResponse";
import { getSearchSuggestions } from "@/app/lib/searchSuggest";
import { normalizeSuggestQuery, SUGGEST_MIN_LENGTH } from "@/app/lib/suggestQuery";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = normalizeSuggestQuery(request.nextUrl.searchParams.get("q") || "");

  if (query.length < SUGGEST_MIN_LENGTH) {
    return NextResponse.json({ suggestions: [] });
  }

  try {
    const { suggestions, degraded } = await getSearchSuggestions(query);
    if (!degraded) {
      return publicArticleJson({ suggestions });
    }
    return NextResponse.json(
      { suggestions },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Error fetching search suggestions:", error);
    return NextResponse.json(
      { suggestions: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}

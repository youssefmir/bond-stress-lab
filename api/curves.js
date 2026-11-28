import { dataset, fetchCurve } from "../scripts/fetch-curves.mjs";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response
      .status(405)
      .json({ error: "Utilisez GET pour consulter la courbe." });
  }
  try {
    const snapshot = await fetchCurve();
    response.setHeader("Cache-Control", "public, max-age=0, s-maxage=900");
    return response.status(200).json(dataset([snapshot]));
  } catch {
    response.setHeader("Cache-Control", "no-store");
    return response.status(502).json({
      error:
        "La BCE n’a pas fourni de courbe complète. Réessayez ultérieurement.",
    });
  }
}

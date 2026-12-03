import { esClient } from "../config/elasticsearch.js";
import { VIDEO_INDEX, CATEGORY_INDEX } from "../constants/indexNames.js";

export const executeSearch = async (searchTerm: string, filters: { category?: string } = {}): Promise<any[]> => {
  try {
    const result = await esClient.search({
      index: VIDEO_INDEX,
      query: {
        bool: {
          should: [
            {
              multi_match: {
                query: searchTerm,
                fields: ["title^3", "categoryName^2", "description", "tags"],
                fuzziness: "AUTO",
              },
            },
            {
              match_phrase_prefix: {
                title: {
                  query: searchTerm,
                  boost: 5,
                },
              },
            },
            {
              match_phrase_prefix: {
                categoryName: {
                  query: searchTerm,
                  boost: 3,
                },
              },
            },
          ],
          minimum_should_match: 1,
          filter: filters.category
            ? [
                {
                  bool: {
                    should: [
                      { term: { category: filters.category } },
                      { match: { categoryName: filters.category } },
                    ],
                    minimum_should_match: 1,
                  },
                },
              ]
            : [],
        },
      },
      highlight: {
        fields: {
          title: {},
          categoryName: {},
          description: {},
        },
      },
    });

    return (result.hits.hits as any[]).map((hit) => ({
      id: hit._id || "",
      ...(hit._source as object),
      score: hit._score,
      highlights: hit.highlight,
    }));
  } catch (error: any) {
    console.warn("Elasticsearch query error (falling back to empty array):", error.message);
    return [];
  }
};

export const getSuggestions = async (prefix: string): Promise<string[]> => {
  try {
    const [videoResult, categoryResult] = await Promise.all([
      esClient.search({
        index: VIDEO_INDEX,
        query: {
          bool: {
            should: [
              { match_phrase_prefix: { title: prefix } },
              { match_phrase_prefix: { categoryName: prefix } },
            ],
          },
        },
        size: 5,
      }),
      esClient.search({
        index: CATEGORY_INDEX,
        query: {
          match_phrase_prefix: {
            name: prefix,
          },
        },
        size: 3,
      }),
    ]);

    const videoTitles = (videoResult.hits.hits as any[])
      .map((h) => h._source?.title as string)
      .filter(Boolean);

    const categoryNames = (categoryResult.hits.hits as any[])
      .map((h) => h._source?.name as string)
      .filter(Boolean);

    return Array.from(new Set([...categoryNames, ...videoTitles]));
  } catch (error: any) {
    return [];
  }
};

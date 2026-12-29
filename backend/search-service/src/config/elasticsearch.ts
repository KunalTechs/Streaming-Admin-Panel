import { Client } from "@elastic/elasticsearch";
import "dotenv/config";
import { VIDEO_INDEX, CATEGORY_INDEX } from "../constants/indexNames.js";

export const esClient = new Client({
  node: process.env.ELASTICSEARCH_URL || "http://localhost:9200",
  headers: {
    accept: "application/json",
    "content-type": "application/json",
  },
});

export const checkConnection = async (): Promise<void> => {
  try {
    const health = await esClient.cluster.health({});
    console.log("Elasticsearch connected:", health.status);

    // Ensure indices exist
    const videoIndexExists = await esClient.indices.exists({ index: VIDEO_INDEX });
    if (!videoIndexExists) {
      await esClient.indices.create({
        index: VIDEO_INDEX,
        mappings: {
          properties: {
            title: { type: "text" },
            description: { type: "text" },
            tags: { type: "text" },
            category: { type: "keyword" },
            categoryName: {
              type: "text",
              fields: { keyword: { type: "keyword", ignore_above: 256 } },
            },
            publishStatus: { type: "keyword" },
            publishAt: { type: "date" },
            expireAt: { type: "date" },
            status: { type: "keyword" },
            duration: { type: "integer" },
          },
        },
      });
      console.log(`✅ Initialized Elasticsearch Index: ${VIDEO_INDEX}`);
    } else {
      try {
        await esClient.indices.putMapping({
          index: VIDEO_INDEX,
          properties: {
            categoryName: {
              type: "text",
              fields: { keyword: { type: "keyword", ignore_above: 256 } },
            },
            publishStatus: { type: "keyword" },
            publishAt: { type: "date" },
            expireAt: { type: "date" },
          },
        });
      } catch (mapErr) {}
    }

    const categoryIndexExists = await esClient.indices.exists({ index: CATEGORY_INDEX });
    if (!categoryIndexExists) {
      await esClient.indices.create({
        index: CATEGORY_INDEX,
        mappings: {
          properties: {
            name: { type: "text" },
            slug: { type: "keyword" },
          },
        },
      });
      console.log(`✅ Initialized Elasticsearch Index: ${CATEGORY_INDEX}`);
    }
  } catch (error) {
    const err = error as Error;
    console.error("Elasticsearch connection/init failed:", err.message);
  }
};

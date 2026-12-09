import { httpError } from '../middleware/errorHandler.ts';
import status from 'http-status';
import type { CollectionAccessor } from '../db/createCollectionAccessor.ts';
import type { CircusContext } from '../typings/middlewares.ts';
import { BSON } from 'mongodb';
import type { z } from 'zod';
import { validate, ValidationError } from '../createValidator.ts';

interface SearchQuery {
  sort: object;
  limit: number;
  page: number;
  skip: number;
}

export const isPatientInfoInFilter = (filter: { [key: string]: any }) => {
  const checkKeyVal = (key: string, value: any) => {
    if (key === '$and' || key === '$or' || key === '$nor') {
      return value.some((item: object) => isPatientInfoInFilter(item));
    } else {
      return /^patientInfo/.test(key);
    }
  };

  if (Object.keys(filter).length === 0) return false;
  return Object.keys(filter).some(key => checkKeyVal(key, filter[key]));
};

/**
 * Parses the `filter` query (EJSON) and checks it with the schema
 * built by `mongoFilter()`.
 */
export const extractFilter = (ctx: CircusContext, schema: z.ZodType) => {
  const urlQuery = ctx.var.query;
  let filter: object;
  try {
    filter = urlQuery.filter
      ? (BSON.EJSON.parse(
          Array.isArray(urlQuery.filter) ? urlQuery.filter[0] : urlQuery.filter
        ) as object)
      : {};
  } catch (err) {
    throw httpError(
      status.BAD_REQUEST,
      'Invalid JSON was passed as a filter string'
    );
  }
  try {
    return validate(schema, filter, 'check') as { [key: string]: any };
  } catch (err: any) {
    if (err instanceof ValidationError) err.phase = 'request';
    throw err;
  }
};

/**
 * Parses URL parameter strings and add defaults if necessary.
 */
const extractSearchOptions = (
  ctx: CircusContext,
  defaultSort: object,
  allowUnlimited: boolean
) => {
  const urlQuery = ctx.var.query;

  const first = (query: string[] | string) =>
    Array.isArray(query) ? query[0] : query;

  let sort;
  if (urlQuery.sort) {
    try {
      sort = JSON.parse(first(urlQuery.sort));
    } catch (err) {
      throw httpError(status.BAD_REQUEST, 'Bad sort parameter. Invalid JSON.');
    }
    if (typeof sort !== 'object' || sort === null || Array.isArray(sort)) {
      throw httpError(
        status.BAD_REQUEST,
        'Bad sort parameter. Non-object passed.'
      );
    }
    if (Object.keys(sort).length > 5) {
      throw httpError(
        status.BAD_REQUEST,
        'Bad sort parameter. Too many sort keys.'
      );
    }
    for (const k in sort) {
      if (sort[k] !== 1 && sort[k] !== -1) {
        throw httpError(
          status.BAD_REQUEST,
          'Bad sort parameter. Invalid key/value pair.'
        );
      }
    }
  } else {
    sort = defaultSort;
  }

  const limit =
    allowUnlimited && 'unlimited' in urlQuery
      ? 9999
      : parseInt(first(urlQuery.limit ?? '20'), 10);
  if (limit > 200 && !allowUnlimited) {
    throw httpError(
      status.BAD_REQUEST,
      'You cannot query more than 200 items at a time.'
    );
  }

  const page = parseInt(first(urlQuery.page || '1'), 10);
  const skip = limit * (page - 1);

  return { sort, limit, page, skip } as SearchQuery;
};

interface RunAggregationOptions {
  filter?: object;
  lookupStages?: object[];
  modifyStages?: object[];
  sort?: object;
  skip?: number;
  limit?: number;
  transform?: (data: any) => any;
  maxCount?: number;
}

interface AggregationResult {
  items: any[];
  totalItems: { count: number }[];
}

export const runAggregation = async (
  model: CollectionAccessor,
  options: RunAggregationOptions
) => {
  const {
    filter,
    lookupStages = [],
    modifyStages = [],
    sort,
    skip,
    limit,
    transform,
    maxCount
  } = options;

  const result = (await model.aggregate([
    ...lookupStages,
    ...(filter ? [{ $match: filter }] : []),
    {
      $facet: {
        items: [
          ...(sort && Object.keys(sort).length >= 1 ? [{ $sort: sort }] : []),
          ...(skip ? [{ $skip: skip }] : []),
          ...(limit ? [{ $limit: limit }] : []),
          ...(modifyStages.length > 0 ? modifyStages : [{ $match: {} }])
        ],
        totalItems: [
          ...(maxCount ? [{ $limit: maxCount }] : []),
          { $count: 'count' }
        ]
      }
    }
  ])) as AggregationResult[];

  const totalItems = result[0].totalItems.length
    ? result[0].totalItems[0].count
    : 0;
  const items = transform ? result[0].items.map(transform) : result[0].items;
  return { items, totalItems };
};

/**
 * Performs a search using Mongo's aggregation framework.
 * @param model The collection accessor that represents the main collection.
 * @param filter The filter object passed to a `$match` stage.
 * @param ctx The request context containing the search parameters.
 * @param lookupStages Pipeline stages passed before `$match`.
 *   Used to "join" other collections or perform other preprocessing tasks.
 * @param modifyStages Pipeline stages passed after `$limit`, `$sort`, etc.
 *   Used to define the shape of the result array.
 * @param opts
 */
export const performAggregationSearch = async (
  model: CollectionAccessor,
  filter: object,
  ctx: CircusContext,
  lookupStages: object[],
  modifyStages: object[],
  opts: Options
) => {
  const { defaultSort, allowUnlimited = false } = opts;
  const query = extractSearchOptions(ctx, defaultSort, allowUnlimited);
  try {
    const { items, totalItems } = await runAggregation(model, {
      filter,
      lookupStages,
      modifyStages,
      sort: opts.sort ?? query.sort,
      skip: query.skip,
      limit: query.limit,
      transform: opts.transform,
      maxCount: opts.maxCount
    });
    return { items, totalItems, page: query.page };
  } catch (err: any) {
    if (err.code === 2) {
      throw httpError(status.BAD_REQUEST, 'Invalid query');
    } else {
      throw err;
    }
  }
};

interface Options {
  transform?: (data: any) => any;
  allowUnlimited?: boolean;
  defaultSort: object;
  sort?: object;
  maxCount?: number;
}

const performSearch = async (
  model: CollectionAccessor,
  filter: object,
  ctx: CircusContext,
  opts: Options
) => {
  const { defaultSort, allowUnlimited = false, transform } = opts;
  const { sort, limit, page, skip } = extractSearchOptions(
    ctx,
    defaultSort,
    allowUnlimited
  );

  try {
    const rawResults = await model.findAll(filter, {
      limit,
      skip,
      sort
    });
    const totalItems = await model.findAsCursor(filter).count();
    const results = transform ? rawResults.map(transform) : rawResults;
    return { items: results, totalItems, page };
  } catch (err: any) {
    if (err.code === 2) {
      throw httpError(status.BAD_REQUEST, 'Invalid query');
    } else {
      throw err;
    }
  }
};

export default performSearch;

import { defineBackend } from '@aws-amplify/backend';
import { RemovalPolicy } from 'aws-cdk-lib';
import { AttributeType, BillingMode, Table } from 'aws-cdk-lib/aws-dynamodb';
import { FunctionUrlAuthType, HttpMethod } from 'aws-cdk-lib/aws-lambda';
import { ingest } from './functions/ingest/resource';
import { recommend } from './functions/recommend/resource';

const backend = defineBackend({ ingest, recommend });

// One table for snapshots and per-station history; expired rows age out via TTL.
const dataStack = backend.createStack('ClearAirData');
const table = new Table(dataStack, 'ClearAir', {
  partitionKey: { name: 'PK', type: AttributeType.STRING },
  sortKey: { name: 'SK', type: AttributeType.STRING },
  billingMode: BillingMode.PAY_PER_REQUEST,
  timeToLiveAttribute: 'ttl',
  removalPolicy: RemovalPolicy.DESTROY,
});

const ingestFn = backend.ingest.resources.lambda;
const recommendFn = backend.recommend.resources.lambda;
table.grantReadWriteData(ingestFn);
table.grantReadData(recommendFn);
backend.ingest.addEnvironment('TABLE_NAME', table.tableName);
backend.recommend.addEnvironment('TABLE_NAME', table.tableName);

const recommendUrl = recommendFn.addFunctionUrl({
  authType: FunctionUrlAuthType.NONE,
  cors: { allowedOrigins: ['*'], allowedMethods: [HttpMethod.GET] },
});

backend.addOutput({
  custom: {
    recommendUrl: recommendUrl.url,
    tableName: table.tableName,
  },
});

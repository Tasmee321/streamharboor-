import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { ErrorCode, LATEST_PROTOCOL_VERSION, ListResourcesRequestSchema, ListResourceTemplatesRequestSchema,
  McpError, ReadResourceRequestSchema, SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import { homePage, publicPages } from './public-pages.js';

export const mcpPath='/mcp';
const modernPath=mcpPath+'/server-card';
const legacyPath='/.well-known/mcp/server-card.json';
const cardType='application/mcp-server-card+json';
const cardUri='mcp://server-card.json';
const serverInfo={name:'com.streamharbortv/public-site',title:'StreamHarbor TV',version:'1.0.0'};
const description='Read-only public information on StreamHarbor TV passes, device setup, support and policies.';
const capabilities={resources:{}};
const resourceNotFound=-32002;

export function createPublicMcp(base,readPage) {
  const href=path=>new URL(path,base).href;
  const endpoint=href(mcpPath);
  const card={
    $schema:'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    ...serverInfo,description,websiteUrl:href('/'),
    icons:[{src:href('/favicon.png'),mimeType:'image/png',sizes:['120x120']}],
    remotes:[{type:'streamable-http',url:endpoint,supportedProtocolVersions:SUPPORTED_PROTOCOL_VERSIONS.filter(version=>version>='2025-03-26')}],
  };
  // The original proposal used a separate well-known card with a capabilities object.
  const legacy={
    ...serverInfo,description,endpoint,serverInfo,protocolVersion:LATEST_PROTOCOL_VERSION,
    transport:{type:'streamable-http',endpoint},capabilities,authentication:{required:false,schemes:[]},
  };
  const modernBody=JSON.stringify(card);
  const documents=new Map([
    [modernPath,{type:cardType,body:modernBody}],
    [legacyPath,{type:'application/json',body:JSON.stringify(legacy)}],
    ['/.well-known/ai-catalog.json',{type:'application/ai-catalog+json',body:JSON.stringify({specVersion:'1.0',entries:[
      {identifier:'urn:air:streamharbortv.com:mcp:public-site',type:cardType,url:href(modernPath)},
    ]})}],
  ]);

  const paths=new Map(['/',...publicPages.keys()].map(path=>[href(path),path]));
  const resources=[['/',homePage],...publicPages].map(([path,[title,description]])=>({
    name:path==='/'?'home':path.slice(1),uri:href(path),title,description,mimeType:'text/markdown',
  }));
  resources.push({name:'server-card',uri:cardUri,title:'MCP Server Card',mimeType:cardType});
  return {
    document:route=>documents.get(route),
    async handle(req,res,body) {
      const server=new Server(serverInfo,{capabilities});
      const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
      server.setRequestHandler(ListResourcesRequestSchema,()=>({resources}));
      server.setRequestHandler(ListResourceTemplatesRequestSchema,()=>({resourceTemplates:[]}));
      server.setRequestHandler(ReadResourceRequestSchema,async ({params:{uri}})=>{
        if (uri===cardUri) return {contents:[{uri,mimeType:cardType,text:modernBody}]};
        const path=paths.get(uri);
        if (!path) throw new McpError(resourceNotFound,'Public resource not found.');
        const text=await readPage(path);
        if (text===undefined) throw new McpError(ErrorCode.InternalError,'Public store information is temporarily unavailable.');
        return {contents:[{uri,mimeType:'text/markdown',text}]};
      });
      try {
        await server.connect(transport);
        await transport.handleRequest(req,res,body);
      } finally {
        await server.close();
      }
    },
  };
}

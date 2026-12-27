import { solveWalk } from './taoyuanWalk';

type Graph = Parameters<typeof solveWalk>[0];
type Position = Parameters<typeof solveWalk>[1];
type Request = { id: number; origin: Position; target?: string; search?: string };
let graph: Promise<Graph> | undefined;

async function load() {
  const response = await fetch('/data/taoyuan-walk.json.gz');
  if (!response.ok || !response.body) throw Error('network');
  const stream = response.headers.get('content-encoding') === 'gzip'
    ? response.body : response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(stream).json() as Graph;
  if (!data.nodes?.length || !data.edges?.length || !data.destinations?.length) throw Error('data');
  // Vehicle stopping points can lie in the roadway. Only pedestrian destinations belong in the list.
  data.destinations = data.destinations.filter(place => place.kind !== 'stop_position');
  return data;
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    const network = await (graph ??= load());
    const target = network.destinations.find(place => place.id === data.target);
    const query = data.search?.trim().toLocaleLowerCase().replace('國立中央大學','中央大學');
    if (query) {
      const matches = network.destinations.filter(p =>
        (p.name + ' ' + (p.name_en ?? '')).toLocaleLowerCase().includes(query)).slice(0, 20);
      self.postMessage({ id: data.id, matches });
      return;
    }
    const result = solveWalk(network, data.origin, 60, target);
    self.postMessage({ id: data.id, target: data.target, result, date: (network as Graph & { meta?: { asOf?: string } }).meta?.asOf?.slice(0, 10) });
  } catch {
    graph = undefined;
    self.postMessage({ id: data.id, error: true });
  }
};

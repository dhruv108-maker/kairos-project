import { useState, useMemo } from "react";
import { Component, Search as SearchIcon } from "lucide-react";
import SimpleBar from "simplebar-react";
import SidebarContent, { type ChildItem, type MenuItem } from "../../vertical/sidebar/sidebaritems";
import { Input } from "@/components/ui/input";
import { Link } from "react-router";

interface SearchResult {
  name: string;
  url: string;
  path: string;
  icon?: ChildItem["icon"];
}

const flattenMenu = (items: Array<MenuItem | ChildItem>, query: string, parentPath = ""): SearchResult[] => {
  const results: SearchResult[] = [];
  for (const item of items) {
    if (!("name" in item)) {
      results.push(...flattenMenu(item.items, query, parentPath));
      continue;
    }
    const currentPath = parentPath ? `${parentPath} → ${item.name}` : item.name;
    if (item.name.toLowerCase().includes(query.toLowerCase()) && item.url) {
      results.push({ name: item.name, url: item.url, path: currentPath, icon: item.icon });
    }
    if (item.items?.length) results.push(...flattenMenu(item.items, query, currentPath));
  }
  return results;
};

function Search() {
  const [query, setQuery] = useState("");
  const results = useMemo(() => query.trim() ? flattenMenu(SidebarContent, query.trim()) : [], [query]);

  return (
    <div className="relative w-full">
      <div className="relative mx-auto flex w-xs items-center">
        <SearchIcon size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Search..." className="rounded-lg pl-10!" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className={`absolute start-0 top-11 z-10 w-full rounded-md border border-border bg-card shadow-md ${query ? "block" : "hidden"}`}>
        <SimpleBar className="custom-scroll h-72 p-4">
          {results.length ? results.map((item) => (
            <Link key={item.url} to={item.url} onClick={() => setQuery("")}
              className="mb-1.5 flex w-full items-center gap-2 overflow-hidden rounded-md bg-input/30 p-2 text-sm font-medium hover:bg-primary/5 hover:text-primary">
              <div className="flex items-center">
                <Component width={18} height={18} />
                <div className="ps-3">
                  <h5 className="mb-1 text-sm">{item.name}</h5>
                  <span className="block max-w-60 truncate text-xs">{item.path}</span>
                </div>
              </div>
            </Link>
          )) : (
            <div className="flex h-full items-center justify-center">
              <h1 className="text-medium font-medium">No Components Found!</h1>
            </div>
          )}
        </SimpleBar>
      </div>
    </div>
  );
}

export default Search;

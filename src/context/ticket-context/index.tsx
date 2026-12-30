import { createContext, useState, useEffect } from "react";
import { TicketType } from "../../types/apps/ticket";
import { getFetcher, deleteFetcher, postFetcher } from "src/api/global-fetcher";
import useSWR from "swr";

export interface TicketContextType {
  tickets: TicketType[];
  deleteTicket: (id: number) => void;
  setTicketSearch: (searchTerm: string) => void;
  searchTickets: (searchTerm: string) => void;
  ticketSearch: string;
  filter: string;
  error: unknown;
  loading: boolean;
  setFilter: (filter: string) => void;
  addTicket: (ticket: TicketType) => void;
}

export const TicketContext = createContext<TicketContextType>({} as TicketContextType);

export const TicketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [tickets, setTickets] = useState<TicketType[]>([]);
  const [ticketSearch, setTicketSearch] = useState("");
  const [filter, setFilter] = useState("total_tickets");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const { data: ticketsData, isLoading: isTicketsLoading, error: ticketsError, mutate } =
    useSWR<{ data: TicketType[] }>("/api/data/ticket/TicketData", getFetcher);

  useEffect(() => {
    if (ticketsData) setTickets(ticketsData.data);
    if (ticketsError) setError(ticketsError);
    setLoading(isTicketsLoading);
  }, [ticketsData, ticketsError, isTicketsLoading]);

  const deleteTicket = async (id: number) => {
    try { await mutate(deleteFetcher("/api/data/ticket/delete", { id })); }
    catch (cause) { console.error("Error deleting ticket:", cause); }
  };

  const searchTickets = (searchTerm: string) => setTicketSearch(searchTerm);

  const addTicket = async (newTicket: TicketType) => {
    try { await mutate(postFetcher("/api/data/ticket/add", newTicket)); }
    catch (cause) { console.error("Error adding ticket:", cause); }
  };

  return (
    <TicketContext.Provider value={{ tickets, error, loading, deleteTicket, setTicketSearch, searchTickets, ticketSearch, filter, setFilter, addTicket }}>
      {children}
    </TicketContext.Provider>
  );
};

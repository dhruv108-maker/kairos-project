import { createContext, useState, useEffect, type ReactNode, type Dispatch, type SetStateAction } from "react";
import { BlogPostType, BlogType } from "src/types/apps/blog";
import React from "react";
import useSWR from "swr";
import { getFetcher } from "src/api/global-fetcher";

export interface BlogContextProps {
  posts: BlogPostType[];
  sortBy: string;
  selectedPost: BlogPostType | null;
  isLoading: boolean;
  setPosts: Dispatch<SetStateAction<BlogPostType[]>>;
  setSortBy: Dispatch<SetStateAction<string>>;
  setSelectedPost: Dispatch<SetStateAction<BlogPostType | null>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  addComment: (postId: number, newComment: BlogType) => void;
  error: unknown;
}

export const BlogContext = createContext<BlogContextProps>({
  posts: [], sortBy: "newest", selectedPost: null, isLoading: true,
  setPosts: () => {}, setSortBy: () => {}, setSelectedPost: () => {},
  setLoading: () => {}, addComment: () => {}, error: null,
});

export const BlogProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [posts, setPosts] = useState<BlogPostType[]>([]);
  const [sortBy, setSortBy] = useState("newest");
  const [selectedPost, setSelectedPost] = useState<BlogPostType | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const { data: postsData, isLoading: isPostsLoading, error: postsError } =
    useSWR<{ data: BlogPostType[] }>("/api/data/blog/BlogPosts", getFetcher);

  useEffect(() => {
    if (postsData) setPosts(postsData.data);
    if (postsError) setError(postsError);
    setLoading(isPostsLoading);
  }, [postsData, postsError, isPostsLoading]);

  const addComment = (postId: number, newComment: BlogType) => {
    setPosts((previous) => previous.map((post) =>
      post.id === postId ? { ...post, comments: [newComment, ...(post.comments || [])] } : post));
  };

  return (
    <BlogContext.Provider value={{ posts, sortBy, selectedPost, isLoading, setPosts, setSortBy, setSelectedPost, setLoading, addComment, error }}>
      {children}
    </BlogContext.Provider>
  );
};

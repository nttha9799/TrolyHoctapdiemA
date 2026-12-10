-- Migration 0010: Backfill 4 default document folders for existing courses without folders

INSERT INTO public.document_folders (user_id, course_id, parent_folder_id, name, order_index)
SELECT
  c.user_id,
  c.id,
  NULL,
  defaults.name,
  defaults.order_index
FROM public.courses c
CROSS JOIN (
  VALUES
    ('Giáo trình', 0),
    ('Bài tập', 1),
    ('Ôn thi', 2),
    ('Tham khảo', 3)
) AS defaults(name, order_index)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_folders df
  WHERE df.course_id = c.id
);

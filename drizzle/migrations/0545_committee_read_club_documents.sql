CREATE OR REPLACE FUNCTION public.can_read_all_club_documents(_user_id uuid, _club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _user_id IS NOT NULL AND _club_id IS NOT NULL AND (
    public.can_manage_club_documents(_user_id, _club_id)
    OR EXISTS (
      SELECT 1 FROM public.club_offices o
      JOIN public.club_members cm ON cm.id = o.club_member_id AND cm.user_id = _user_id AND cm.status = 'active'
      WHERE o.club_id = _club_id AND o.ended_at IS NULL
    )
  );
$$;
REVOKE ALL ON FUNCTION public.can_read_all_club_documents(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_all_club_documents(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.my_can_read_all_club_documents(_club_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.can_read_all_club_documents(auth.uid(), _club_id);
$$;
REVOKE ALL ON FUNCTION public.my_can_read_all_club_documents(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_can_read_all_club_documents(uuid) TO authenticated;

DROP POLICY IF EXISTS "Managers and members read document categories" ON public.club_document_categories;
CREATE POLICY "Managers and members read document categories" ON public.club_document_categories FOR SELECT TO authenticated
USING (public.can_read_all_club_documents(auth.uid(), club_id) OR (members_visible AND public.is_club_member(auth.uid(), club_id)));

DROP POLICY IF EXISTS "Managers and members read documents" ON public.club_documents;
CREATE POLICY "Managers and members read documents" ON public.club_documents FOR SELECT TO authenticated
USING (public.can_read_all_club_documents(auth.uid(), club_id) OR (members_visible AND public.is_club_member(auth.uid(), club_id) AND public.club_document_member_visible(id)));

CREATE OR REPLACE FUNCTION public.can_read_club_library_file(_path text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.club_documents d
    WHERE d.file_path = _path
      AND (
        public.can_read_all_club_documents(auth.uid(), d.club_id)
        OR (public.is_club_member(auth.uid(), d.club_id) AND public.club_document_member_visible(d.id))
      )
  );
$$;
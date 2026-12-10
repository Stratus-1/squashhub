CREATE OR REPLACE TRIGGER trg_bookings_shelly_schedule_upd
AFTER UPDATE ON public.bookings
FOR EACH ROW
WHEN (
  OLD.date IS DISTINCT FROM NEW.date
  OR OLD.start_time IS DISTINCT FROM NEW.start_time
  OR OLD.end_time IS DISTINCT FROM NEW.end_time
  OR OLD.court_id IS DISTINCT FROM NEW.court_id
  OR OLD.status IS DISTINCT FROM NEW.status
)
EXECUTE FUNCTION public.notify_court_lights_schedule();
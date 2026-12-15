import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PeakNoShowPanel } from '@/components/club-admin/PeakNoShowPanel';
import { BookingArrivalBanner } from '@/components/BookingArrivalBanner';
const state=vi.hoisted(()=>({arrivals:[] as any[]}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
 const result=table==='bookings'?{data:[{id:'game',date:'2026-12-16',start_time:'18:00:00',club_member_id:'a',opponent_member_id:'b',court_id:1}]}:table==='booking_arrivals'?{data:state.arrivals}:table==='club_members'?{data:[{id:'a',name:'Player A'},{id:'b',name:'Player B'}]}:table==='courts'?{data:[{id:1,name:'Court 1'}]}:{data:[]};
 const q:any={then:(resolve:any)=>Promise.resolve(result).then(resolve)};
 for(const k of ['select','eq','gte','lte','neq','not','limit','order','in'])q[k]=()=>q;
 return q;
}}}));
vi.mock('@/hooks/use-booking-arrival',()=>({useBookingArrival:()=>({target:{attendance_only:true,court_name:'Court 1',start_time:'18:00:00'},checking:false,message:null,checkIn:vi.fn()})}));
const club:any={id:'c',peak_penalties_enabled:true,lights_integration_enabled:true,peak_penalties_enabled_at:'2026-12-10T00:00:00Z',peak_weekday_start:'16:00',peak_weekday_end:'19:00',attendance_observation_started_at:'2026-12-15T07:00:00Z',attendance_observation_until:'2026-12-17T07:00:00Z'};
afterEach(()=>{cleanup();vi.restoreAllMocks();state.arrivals=[];});
function panel(){vi.spyOn(Date,'now').mockReturnValue(Date.parse('2026-12-16T18:20:00+02:00'));return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><PeakNoShowPanel club={club}/></QueryClientProvider>);}
describe('attendance-only screens',()=>{
 it('shows unknown attendance rather than claiming absence',async()=>{
  panel();expect(await screen.findByText('Attendance unknown — check with the players')).toBeTruthy();
  expect(screen.getByText('Player A & Player B')).toBeTruthy();
 });
 it('removes the game when either player has arrived',async()=>{
  state.arrivals=[{booking_id:'game'}];panel();expect(await screen.findByText('Nothing to review.')).toBeTruthy();
  expect(screen.queryByText('Player A & Player B')).toBeNull();
 });
 it('never threatens release or lights-off in the observation prompt',()=>{
  render(<BookingArrivalBanner/>);expect(screen.getByText(/Lights and booking are unchanged/)).toBeTruthy();
  expect(screen.queryByText(/booking is released/)).toBeNull();
 });
});

// Offline comparison only. Reads the synthetic, already remuxed FLV fixture
// from the benchmark directory. No input URLs or configurable destinations.
#include <array>
#include <chrono>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <windows.h>
using Socket=SOCKET;
double cpuMs(){
 FILETIME created,exited,kernel,user;
 if(!GetProcessTimes(GetCurrentProcess(),&created,&exited,&kernel,&user))throw std::runtime_error("cpu");
 auto ticks=[](FILETIME v){return (uint64_t(v.dwHighDateTime)<<32)|v.dwLowDateTime;};
 return double(ticks(kernel)+ticks(user))/10000;
}
#else
#include <arpa/inet.h>
#include <netinet/tcp.h>
#include <sys/resource.h>
#include <sys/socket.h>
#include <unistd.h>
using Socket=int;
constexpr Socket INVALID_SOCKET=-1;
double cpuMs(){
 rusage r{};
 if(getrusage(RUSAGE_SELF,&r))throw std::runtime_error("cpu");
 return (r.ru_utime.tv_sec+r.ru_stime.tv_sec)*1000.+(r.ru_utime.tv_usec+r.ru_stime.tv_usec)/1000.;
}
#endif

using Clock=std::chrono::steady_clock;
using namespace std::chrono;
struct Timer {
#ifdef _WIN32
 // A per-process high resolution timer avoids changing the system clock
 // resolution. Fall back to the standard sleep on older Windows versions.
 HANDLE timer;
 explicit Timer(bool portable):timer(portable?nullptr:CreateWaitableTimerExW(nullptr,nullptr,0x2,TIMER_ALL_ACCESS)){}
 ~Timer(){if(timer)CloseHandle(timer);}
#else
 explicit Timer(bool){}
#endif
 void wait(Clock::time_point due){
  while(Clock::now()<due){
#ifdef _WIN32
   if(timer){
    LARGE_INTEGER delay;
    delay.QuadPart=-duration_cast<nanoseconds>(due-Clock::now()).count()/100;
    if(delay.QuadPart>=0)continue;
    if(!SetWaitableTimer(timer,&delay,0,nullptr,nullptr,FALSE)||
       WaitForSingleObject(timer,INFINITE)!=WAIT_OBJECT_0)throw std::runtime_error("timer");
    continue;
   }
#endif
   std::this_thread::sleep_until(due);
  }
 }
};

int main(int argc,char** argv)try{
 if(argc!=2&&argc!=3)return 1;
 const auto port=std::stoi(argv[1]);
 if(port<1||port>65535)return 1;
 std::ifstream input("fixture.flv",std::ios::binary|std::ios::ate);
 if(!input||input.tellg()<13||input.tellg()>256*1024*1024)return 1;
 std::vector<unsigned char> data(size_t(input.tellg()));
 input.seekg(0);
 if(!input.read(reinterpret_cast<char*>(data.data()),data.size()))return 1;
#ifdef _WIN32
 WSADATA ws;
 if(WSAStartup(MAKEWORD(2,2),&ws))return 1;
#endif
 sockaddr_in dest{};
 dest.sin_family=AF_INET;
 dest.sin_port=htons(uint16_t(port));
 dest.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
 std::array<Socket,5> sinks;
 for(auto& s:sinks){
  s=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP);
  int on=1;
  if(s==INVALID_SOCKET||setsockopt(s,IPPROTO_TCP,TCP_NODELAY,reinterpret_cast<char*>(&on),sizeof(on))||
     connect(s,reinterpret_cast<sockaddr*>(&dest),sizeof(dest)))return 1;
 }
 auto broadcast=[&](size_t i,size_t n){
  for(auto s:sinks){
   for(size_t pos=0;pos<n;){
    const auto sent=send(s,reinterpret_cast<char*>(data.data()+i+pos),int(n-pos),0);
    if(sent<=0)throw std::runtime_error("write");
    pos+=size_t(sent);
   }
  }
 };
 auto u24=[&](size_t p){return uint32_t(data[p])<<16|uint32_t(data[p+1])<<8|data[p+2];};
 Timer timer(argc==3&&std::string(argv[2])=="--portable");
 std::vector<int64_t> lag;
 const auto cpu=cpuMs();
 const auto start=Clock::now();
 broadcast(0,13);
 for(size_t i=13;i<data.size();){
  if(data.size()-i<17)return 1;
  const size_t n=15+u24(i+1);
  if(n<17||n>data.size()-i)return 1;
  const auto due=start+milliseconds(u24(i+4)|(uint32_t(data[i+7])<<24));
  timer.wait(due);
  lag.push_back(duration_cast<microseconds>(Clock::now()-due).count());
  broadcast(i,n);
  i+=n;
 }
 const double elapsed=duration<double,std::milli>(Clock::now()-start).count();
 const double used=cpuMs()-cpu;
 for(auto s:sinks){
#ifdef _WIN32
  closesocket(s);
#else
  close(s);
#endif
 }
#ifdef _WIN32
 WSACleanup();
#endif
 std::cout<<"{\"elapsedMs\":"<<elapsed<<",\"cpuMs\":"<<used<<",\"timer\":\""
#ifdef _WIN32
          <<(timer.timer?"waitable":"sleep_until")
#else
          <<"sleep_until"
#endif
          <<"\",\"lagUs\":[";
 for(size_t i=0;i<lag.size();++i)std::cout<<(i?",":"")<<lag[i];
 std::cout<<"]}\n";
 return 0;
}catch(...){return 1;}

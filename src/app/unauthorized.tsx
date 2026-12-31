// 앱 어디에서든 401 이면 접근 코드 화면이다. 새 가족 코드를 만들면 앞 코드로 들어온 기기의 쿠키는 서명이 맞아 관문(proxy)을 지나고,
// 쪽의 requireAccess() 가 401 을 낸다(다른 가족 spec 설계 3 · AC-8, 13절 C366).
export { default } from "./(setup)/access/unauthorized";

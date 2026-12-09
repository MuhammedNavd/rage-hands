# RED HANDS game server.
# The duel loop is a long-lived process, so this is a container deployment,
# not a serverless function: Vercel cannot keep a 120 Hz loop alive between
# requests.
# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY src/RedHands.Game/RedHands.Game.csproj src/RedHands.Game/
COPY src/RedHands.Api/RedHands.Api.csproj src/RedHands.Api/
RUN dotnet restore src/RedHands.Api/RedHands.Api.csproj

COPY src/ src/
RUN dotnet publish src/RedHands.Api/RedHands.Api.csproj -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app ./

ENV ASPNETCORE_URLS=http://0.0.0.0:8080
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 8080

ENTRYPOINT ["dotnet", "RedHands.Api.dll"]
